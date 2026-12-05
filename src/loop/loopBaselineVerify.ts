import fs from 'node:fs'
import type { LoopConfig } from './loopConfig.js'
import type { VerifyResult } from './loopVerify.js'
import { isEnvVerifyFailure } from './verifyClass.js'

export type BaselineVerifyMode = LoopConfig['baselineVerify']

export const BASELINE_GREEN_PARK_REASON =
  'verify already green on the untouched baseline — verify.sh cannot tell done from not done; ' +
  'tighten it or set baselineVerify: "off"'

export type BaselineVerifyDecision =
  | { action: 'continue'; log: string }
  | { action: 'park'; reason: string }

/**
 * True when log.ndjson holds at least one iteration record: a worker has already touched
 * the tree, so it is no longer an untouched baseline. Unreadable or malformed lines are ignored.
 */
export function hasPriorIterations(logPath: string): boolean {
  let text: string
  try {
    text = fs.readFileSync(logPath, 'utf8')
  } catch {
    return false
  }
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const record = JSON.parse(line) as { iteration?: unknown }
      if (typeof record.iteration === 'number' && record.iteration >= 1) return true
    } catch {
      continue
    }
  }
  return false
}

/** Whether the baseline verify should run at all (before iteration 1). */
export function shouldRunBaselineVerify(input: {
  mode: BaselineVerifyMode
  resumed: boolean
  hasVerifyCommand: boolean
}): boolean {
  return input.mode !== 'off' && !input.resumed && input.hasVerifyCommand
}

/** Decide what to do with the baseline verify result. */
export function decideBaselineVerify(
  mode: BaselineVerifyMode,
  verify: VerifyResult,
): BaselineVerifyDecision {
  if (isEnvVerifyFailure(verify)) {
    return { action: 'continue', log: 'baseline verify hit an environment failure — continuing' }
  }
  if (!verify.complete) {
    return { action: 'continue', log: 'baseline verify red — ok' }
  }
  if (mode === 'park') {
    return { action: 'park', reason: BASELINE_GREEN_PARK_REASON }
  }
  return {
    action: 'continue',
    log: `warn: ${BASELINE_GREEN_PARK_REASON} (baselineVerify: "warn", continuing)`,
  }
}
