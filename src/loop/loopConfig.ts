import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { isConfinedDeliverablePath } from './loopDeliverables.js'
import {
  AgentModelError,
  LOOP_RUNTIME_VALUES,
  LOOP_REASONING_EFFORTS,
  clearIncompatibleAgentFieldsOnRuntimeSwitch,
  clearIncompatibleReviewFieldsOnRuntimeSwitch,
  effectiveReviewRuntime,
  validateLoopAgentConfig,
  type LoopRuntime,
} from './loopAgentConfig.js'
import {
  hitlCheckDescriptionSchema,
  taskwarriorProjectSchema,
  taskwarriorUuidSchema,
} from '../integrations/taskwarrior.js'
import { hitlProviderSchema } from '../integrations/hitlConfig.js'
import { formatPreflightMessage, validateGoalPreflight } from './loopPreflight.js'
import { loopExtensionFieldsSchema } from './loopExtensions.js'
import { migrateLegacySyncPostgres } from './loopConfigLegacy.js'
import { applyLoopDefaults } from './loopDefaults.js'
import {
  applyCostPreset,
  isCostPreset,
  parseCostPresetsCatalog,
  type UserCostPresetMap,
} from './costPreset.js'
import { emptyDetection, type DetectionResult } from '../cli/detectRuntimes.js'
import { loopModeSchema } from './loopMode.js'
import { isTrivialVerifyCommand, trivialVerifyWarning } from './trivialVerify.js'
import { lintVerifyScript, verifyScriptLintWarning } from './verifyScriptLint.js'
import { loadLoopDefaultsForDir, loadLoopCostPresetsForDir } from '../context/repoProfile.js'

export const loopRuntimeSchema = z.enum(LOOP_RUNTIME_VALUES)

/** `cursor, cline-pass, …, or dsh` — keep CLI error copy generated from the enum. */
export function formatLoopRuntimeCliList(): string {
  const last = LOOP_RUNTIME_VALUES[LOOP_RUNTIME_VALUES.length - 1]
  return `${LOOP_RUNTIME_VALUES.slice(0, -1).join(', ')}, or ${last}`
}

export function parseLoopRuntimeCli(value: string | undefined): LoopRuntime | undefined {
  const parsed = loopRuntimeSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export function loopRuntimeFlagError(flag: string): string {
  return `${flag} must be ${formatLoopRuntimeCliList()}`
}

export const loopVerifyModeSchema = z.enum(['command', 'skill']).default('command')

function isRepoRelativeGlob(value: string): boolean {
  if (value.startsWith('/') || value.startsWith('\\') || /^[A-Za-z]:[\\/]/.test(value)) return false
  return !value.split(/[\\/]/).includes('..')
}

const protectedGlobSchema = z.string().trim().min(1).refine(isRepoRelativeGlob, {
  message: 'must be a repo-relative glob (no absolute paths or .. segments)',
})

export const loopConfigSchema = loopExtensionFieldsSchema
  .extend({
    maxIterations: z.number().int().min(1).max(50).default(8),
    /**
     * Dollar cap (USD). When cumulative cost crosses this, the loop stops with
     * `status: waiting` and opens a HITL `budget` checkpoint instead of starting
     * the next worker. Omit = no cap (today's behavior).
     */
    maxCostUsd: z.number().positive().optional(),
    verify: z.string().min(1),
    /** Repo-relative files the worker must create before verify (optional deliverable guard). */
    deliverables: z
      .array(
        z.string().min(1).refine(isConfinedDeliverablePath, {
          message: 'deliverables must be repo-relative paths inside the repo (no absolute paths or ..)',
        }),
      )
      .optional(),
    /**
     * Repo-relative globs of tests/test-runner config the worker may not change. Edits are
     * reverted and fail the iteration. Unset or [] = off.
     */
    protectedPaths: z.array(protectedGlobSchema).optional(),
    /** Globs (within protectedPaths) where brand-new files are allowed; existing files stay protected. */
    protectedAllowNew: z.array(protectedGlobSchema).optional(),
    /** Extra worker calls when deliverables are missing or empty (0–5). */
    deliverableNudges: z.number().int().min(0).max(5).default(2),
    /**
     * Harness-owned bootstrap shell, run once before the first worker.
     * When unset, `setup.sh` beside GOAL.md is used if that file exists.
     */
    setup: z.string().trim().min(1).optional(),
    /** command = shell verify only (default); skill = agent reads verifySkill then runs verify shell. */
    verifyMode: loopVerifyModeSchema,
    /** Path to VERIFY.skill.md — required when verifyMode is skill (loop dir or repo root). */
    verifySkill: z.string().trim().min(1).optional(),
    finalVerify: z.string().optional(),
    /**
     * Run verify once before iteration 1 on fresh runs. park = a green baseline parks the
     * loop as `waiting` (verify cannot tell done from not done); warn = log and continue;
     * off = skip the baseline run.
     */
    baselineVerify: z.enum(['park', 'warn', 'off']).default('park'),
    runtime: loopRuntimeSchema,
    /**
     * Named worker/judge stack. Built-in names (minmax|balanced|cursor) bind from
     * detection; user names resolve from the repo profile `costPresets` map. The
     * string is the name only — the expanded keys live in runtime/model/review*.
     */
    costPreset: z.string().optional(),
    model: z.string().optional(),
    /** Primary judge runtime. Unset → the worker `runtime` (see effectiveReviewRuntime). */
    reviewRuntime: loopRuntimeSchema.optional(),
    /** Judge model for quality review / review-gate. Unset → resolveReviewAgent(). */
    reviewModel: z.string().optional(),
    escalateModel: z.string().optional(),
    escalateAfterStagnation: z.number().int().min(1).max(10).default(2),
    /**
     * AgentBaton-style one-time capable → efficient handoff (arXiv:2610.35959).
     * When set, the harness latches onto this cheaper same-runtime model for
     * all remaining iterations once detectHandoffReadiness() fires. Unset = off.
     */
    handoffModel: z.string().optional(),
    /** Earliest iteration the handoff detector may fire (default 2). */
    handoffMinIteration: z.number().int().min(1).max(50).default(2),
    /** Worker/verify thinking dial when the runtime honors it. Omit or `none` = off. */
    reasoningEffort: z.enum(LOOP_REASONING_EFFORTS).optional(),
    /** Ceiling for the reasoning ladder (runtimes that honor reasoningEffort). */
    escalateReasoningEffort: z.enum(LOOP_REASONING_EFFORTS).optional(),
    /** Tiers to step reasoning effort up per iteration once past iteration 1. */
    reasoningEscalationStep: z.number().int().min(1).max(2).default(1),
    /** Reasoning tier to use on the escalated model. Defaults to the ceiling tier. */
    escalateModelReasoningEffort: z.enum(LOOP_REASONING_EFFORTS).optional(),
    taskwarriorUuid: taskwarriorUuidSchema.optional(),
    /** Override repo profile taskwarriorProject for HITL tasks. */
    taskwarriorProject: taskwarriorProjectSchema.optional(),
    hitlProvider: hitlProviderSchema.optional(),
    hitlFileDir: z.string().trim().min(1).optional(),
    hitlCommand: z.string().trim().min(1).optional(),
    hitlLinearTeam: z.string().trim().min(1).optional(),
    delayMs: z.number().int().min(0).max(60_000).default(1500),
    postQualityReview: z.union([z.boolean(), z.literal('auto')]).default('auto'),
    /**
     * Override inferred loop risk for postQualityReview "auto" (and review-preview).
     * When set to high|medium|low, skips keyword inference from GOAL + verify.
     */
    reviewRisk: z.enum(['auto', 'high', 'medium', 'low']).default('auto'),
    /** Per-loop keyword merge on top of repo REVIEWS.md / defaults. */
    loopRiskProfile: z
      .object({
        high: z.array(z.string().trim().min(1)).optional(),
        medium: z.array(z.string().trim().min(1)).optional(),
        low: z.array(z.string().trim().min(1)).optional(),
      })
      .optional(),
    /** When true, post-success review must not return BLOCKERS to complete the loop. */
    reviewGate: z.boolean().default(false),
    /** Max review-triggered fix rounds when reviewGate is on (each cycle re-runs review). */
    maxReviewCycles: z.number().int().min(1).max(5).default(2),
    /** When reviewGate exhausts, escalate to a human (HITL task) instead of hard-failing. */
    reviewGateHitl: z.boolean().default(false),
    /** Max retries for a transient UNKNOWN (unparseable) review verdict, independent of maxReviewCycles. */
    unparseableReviewRetries: z.number().int().min(1).max(5).default(2),
    /** On a BLOCKERS fix round, run the lighter scope-limited blocker re-check instead of the full review. */
    reviewBlockerRecheck: z.boolean().default(true),
    /**
     * When true, downgrade error+impact blockers that lack a citeable path in the
     * merge-base…working-tree changed set (reproduce-before-report phase 2a).
     */
    reviewReproduce: z.boolean().default(false),
    /**
     * When true (with reviewReproduce), run a fresh review session on remaining
     * gating blockers and DROP candidates without reproduce evidence (phase 2b).
     */
    reviewReproduceAgent: z.boolean().default(false),
    /**
     * Optional second residual judge. Unset = disabled.
     * Same runtimes as reviewRuntime. Runs after primary review (+ optional reproduce filters).
     */
    reviewSecondaryRuntime: loopRuntimeSchema.optional(),
    /** Judge model for secondary review. Defaults per reviewSecondaryRuntime. */
    reviewSecondaryModel: z.string().optional(),
    /** Run repo profile syncCommand after success. Legacy alias: syncPostgres. */
    syncOnSuccess: z.boolean().default(true),
    hitlCheck: hitlCheckDescriptionSchema.optional(),
    stagnationThreshold: z.number().int().min(0).max(10).default(3),
    /** Max consecutive transient worker SDK faults before parking (working tree preserved). */
    maxConsecutiveTransientAgentErrors: z.number().int().min(1).max(10).default(3),
    /** When true, one stall round runs two guided probe workers before model escalation. */
    stallProbes: z.boolean().default(false),
    /** forward = incremental fix; reverse = clean-room rebuild toward goal. */
    mode: loopModeSchema,
    /** Wait for Enter between iterations (watch-the-loop tuning). Skipped when stdin is not a TTY. */
    pauseAfterIteration: z.boolean().default(false),
    /** Read failure-context.md written by a meta-loop probe into the prompt. */
    injectFailureContext: z.boolean().default(false),
    /** Opt-in: read/write lessons.md from prior green runs (verify gotchas). */
    lessons: z.boolean().default(false),
    /** Send completion report to Telegram when repo profile + env are configured. */
    notifyTelegram: z.boolean().default(true),
    /**
     * Optional shell after CLI exit (overrides repo profile notifyCommand).
     * Env: LOOP_COMPLETE, LOOP_EXIT_CODE, LOOP_REASON, LOOP_BUNDLE, LOOP_REPORT, …
     */
    notifyCommand: z.string().trim().min(1).optional(),
    /** Attach latest review.md to Telegram after the completion summary (when present). */
    telegramAttachReview: z.boolean().default(true),
    /**
     * When true, open a HITL checkpoint if the loop ends incomplete (even when Telegram
     * failure notify succeeded). Default false to avoid issue spam on verify misses.
     */
    hitlOnFailure: z.boolean().default(false),
    /**
     * Abort before the loop if Telegram notify is enabled but preflight (getMe) fails.
     * CLI --require-notify also sets this.
     */
    requireNotify: z.boolean().default(false),
    /**
     * When true, treat shell commands from this loop as pre-reviewed (skips --trust-config gate).
     * Prefer explicit --trust-config for one-off runs.
     */
    trustConfig: z.boolean().default(false),
    /**
     * Emit `AGENT_LOOP_DONE` JSON on stdout when the CLI exits (for Cursor background
     * shell `notify_on_output`). Disable with --no-completion-signal or
     * AGENT_LOOP_NO_COMPLETION_SIGNAL=1.
     */
    completionSignal: z.boolean().default(true),
    /** Write human-readable run-report.md when the loop finishes (or via export-run). */
    exportRunReport: z.boolean().default(true),
    /**
     * Copy curated artifacts to `.cursor/loop-exports/<slug>/` (not gitignored)
     * for cloud/PR/meta-review. Default true.
     */
    exportPack: z.boolean().default(true),
    /** Record tool timeline in transcript.ndjson and enrich log.ndjson tool counts. */
    exportTranscript: z.boolean().default(true),
    /** Comment on the open PR after CLI exit (overrides profile notifyPrComment when set). */
    notifyPrComment: z.boolean().optional(),
    /**
     * Optional localhost preview shell. `agent-loop-prompt` runs this after a
     * successful grind (trust-gated at that execute site). `agent-loop run`
     * does not execute it.
     */
    preview: z.string().trim().min(1).optional(),
  })
  .superRefine((config, ctx) => {
    if (config.verifyMode === 'skill' && !config.verifySkill) {
      ctx.addIssue({
        code: 'custom',
        message: 'verifySkill is required when verifyMode is "skill"',
        path: ['verifySkill'],
      })
    }
    try {
      validateLoopAgentConfig(config)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      const field = err instanceof AgentModelError ? err.field : 'model'
      ctx.addIssue({ code: 'custom', message, path: [field] })
    }
  })

export type LoopConfig = z.infer<typeof loopConfigSchema>

export type LoadedLoopBundle = {
  loopDir: string
  goal: string
  config: LoopConfig
  logPath: string
}

/** Accept legacy loop.json field `syncPostgres` as alias for syncOnSuccess. */
export type ParseLoopConfigOptions = {
  detection?: DetectionResult
  /** Repo profile `costPresets` map — user-authored named stacks. */
  costPresets?: UserCostPresetMap
}

/**
 * No `runtime` and no `costPreset` → pick from detected runtimes (minmax ladder) instead of a
 * hardcoded runtime. No detected runtime → parse fails and says to set `runtime`.
 */
function withImplicitPreset(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw
  const record = raw as Record<string, unknown>
  if (record.runtime !== undefined || record.costPreset !== undefined) return raw
  return { ...record, costPreset: 'minmax' }
}

export function parseLoopConfig(raw: unknown, options?: ParseLoopConfigOptions): LoopConfig {
  const migrated = migrateLegacySyncPostgres(raw)
  const costPresets =
    options?.costPresets !== undefined ? parseCostPresetsCatalog(options.costPresets) : undefined

  const implicit = withImplicitPreset(migrated)
  let withPreset: unknown
  try {
    withPreset = applyCostPreset(implicit, options?.detection ?? emptyDetection(), costPresets)
  } catch (error) {
    if (implicit === migrated) throw error
    throw new Error(
      'loop.json sets no runtime and no costPreset, and no worker runtime was detected on this machine. ' +
        'Set "runtime" (and "model") in loop.json, or install a runtime and run agent-check.',
    )
  }

  const presetName = (withPreset as Record<string, unknown>).costPreset
  if (typeof presetName === 'string') {
    const known =
      isCostPreset(presetName) ||
      (costPresets !== undefined &&
        Object.prototype.hasOwnProperty.call(costPresets, presetName))
    if (!known) {
      throw new Error(`unknown costPreset "${presetName}"`)
    }
  }

  return loopConfigSchema.parse(withPreset)
}

export function resolveLoopDir(loopDirArg: string, repoRoot: string): string {
  const resolved = path.isAbsolute(loopDirArg) ? loopDirArg : path.join(repoRoot, loopDirArg)
  return path.resolve(resolved)
}

export function loadLoopBundle(
  loopDir: string,
  options?: {
    defaults?: Record<string, unknown>
    detection?: DetectionResult
    costPresets?: UserCostPresetMap
  },
): LoadedLoopBundle {
  const goalPath = path.join(loopDir, 'GOAL.md')
  const configPath = path.join(loopDir, 'loop.json')

  if (!fs.existsSync(goalPath)) {
    throw new Error(`Missing GOAL.md in ${loopDir}`)
  }
  if (!fs.existsSync(configPath)) {
    throw new Error(`Missing loop.json in ${loopDir}`)
  }

  const goal = fs.readFileSync(goalPath, 'utf8').trim()
  if (!goal) {
    throw new Error(`GOAL.md is empty in ${loopDir}`)
  }

  const preflight = validateGoalPreflight(goal)
  if (preflight.warnings.length > 0) {
    console.error(
      `[agent-loop] GOAL.md preflight warnings for ${loopDir}:\n${formatPreflightMessage({ ...preflight, errors: [] })}`,
    )
  }
  if (!preflight.ok) {
    throw new Error(
      `GOAL.md preflight failed in ${loopDir}:\n${formatPreflightMessage(preflight)}\nSee templates/GOAL.template.md`,
    )
  }

  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as unknown
  const defaults =
    options && 'defaults' in options ? options.defaults : loadLoopDefaultsForDir(loopDir)
  const costPresets =
    options && 'costPresets' in options ? options.costPresets : loadLoopCostPresetsForDir(loopDir)
  const config = parseLoopConfig(applyLoopDefaults(raw, defaults), {
    detection: options?.detection,
    costPresets,
  })

  if (isTrivialVerifyCommand(config.verify)) {
    console.error(
      `[agent-loop] warn: ${trivialVerifyWarning(path.basename(loopDir), config.verify)}`,
    )
  }

  const verifyShPath = path.join(loopDir, 'verify.sh')
  if (fs.existsSync(verifyShPath)) {
    const lint = lintVerifyScript(fs.readFileSync(verifyShPath, 'utf8'))
    if (!lint.ok || lint.warnings.length > 0) {
      console.error(`[agent-loop] warn: ${verifyScriptLintWarning(path.basename(loopDir), lint)}`)
    }
  }

  return {
    loopDir,
    goal,
    config,
    logPath: path.join(loopDir, 'log.ndjson'),
  }
}

/** Fields whose values may be cleared when the owning runtime switches. */
type ReconciledModelField = 'model' | 'escalateModel' | 'handoffModel' | 'reviewModel' | 'reviewSecondaryModel'

export function mergeLoopConfig(base: LoopConfig, overrides: Partial<LoopConfig>): LoopConfig {
  const cleanedOverrides: Partial<LoopConfig> = Object.fromEntries(
    Object.entries(overrides).filter(([, v]) => v !== undefined),
  )
  const next = { ...base, ...cleanedOverrides }

  const worker = clearIncompatibleAgentFieldsOnRuntimeSwitch({
    previousRuntime: base.runtime,
    nextRuntime: next.runtime,
    model: next.model,
    escalateModel: next.escalateModel,
    handoffModel: next.handoffModel,
    modelOverridden: cleanedOverrides.model !== undefined,
    escalateModelOverridden: cleanedOverrides.escalateModel !== undefined,
    handoffModelOverridden: cleanedOverrides.handoffModel !== undefined,
  })

  const review = clearIncompatibleReviewFieldsOnRuntimeSwitch({
    previousReviewRuntime: effectiveReviewRuntime(base),
    nextReviewRuntime: effectiveReviewRuntime(next),
    reviewModel: next.reviewModel,
    reviewModelOverridden: cleanedOverrides.reviewModel !== undefined,
  })

  const secondary =
    base.reviewSecondaryRuntime !== undefined && next.reviewSecondaryRuntime !== undefined
      ? clearIncompatibleReviewFieldsOnRuntimeSwitch({
          previousReviewRuntime: base.reviewSecondaryRuntime,
          nextReviewRuntime: next.reviewSecondaryRuntime,
          reviewModel: next.reviewSecondaryModel,
          reviewModelOverridden: cleanedOverrides.reviewSecondaryModel !== undefined,
          runtimeField: 'reviewSecondaryRuntime',
          modelField: 'reviewSecondaryModel',
        })
      : { reviewModel: next.reviewSecondaryModel, warnings: [] }

  for (const warning of [...worker.warnings, ...review.warnings, ...secondary.warnings]) {
    console.error(`[agent-loop] ${warning}`)
  }

  const reconciled: Array<[ReconciledModelField, string | undefined]> = [
    ['model', worker.model],
    ['escalateModel', worker.escalateModel],
    ['handoffModel', worker.handoffModel],
    ['reviewModel', review.reviewModel],
    ['reviewSecondaryModel', secondary.reviewModel],
  ]
  for (const [field, value] of reconciled) {
    if (value === undefined) delete next[field]
    else next[field] = value
  }

  return loopConfigSchema.parse(next)
}
