import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { matchGlob } from './globMatch.js'
import { attachVerifyClass } from './verifyClass.js'
import type { VerifyResult } from './loopVerify.js'

export const PROTECTED_PATHS_VERIFY_COMMAND = '(protected paths)'

export type ProtectedPathsConfig = {
  protectedPaths?: string[]
  protectedAllowNew?: string[]
}

export type ProtectedSnapshot = {
  repoRoot: string
  globs: string[]
  allowNew: string[]
  /** relPath → contents (binary-safe) at snapshot time. */
  files: Map<string, Buffer>
}

export type ProtectedRestoreResult = {
  restored: string[]
  removed: string[]
}

function walk(root: string, dir: string, out: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(root, abs, out)
    else if (entry.isFile()) out.push(path.relative(root, abs).split(path.sep).join('/'))
  }
}

/** Tracked + untracked-not-ignored files; recursive walk when not a git repo. */
export function listCandidateFiles(repoRoot: string): string[] {
  const res = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  })
  if (res.status === 0 && typeof res.stdout === 'string') {
    return [...new Set(res.stdout.split('\0').filter(Boolean))].filter((rel) => {
      const abs = path.join(repoRoot, rel)
      return fs.existsSync(abs) && fs.statSync(abs).isFile()
    })
  }
  const out: string[] = []
  walk(repoRoot, repoRoot, out)
  return out
}

function matchesAny(globs: string[], rel: string): boolean {
  return globs.some((g) => matchGlob(g, rel))
}

/** Returns null when the feature is off (no protectedPaths): no git calls are made. */
export function snapshotProtectedPaths(
  repoRoot: string,
  config: ProtectedPathsConfig,
): ProtectedSnapshot | null {
  const globs = config.protectedPaths ?? []
  if (globs.length === 0) return null
  const files = new Map<string, Buffer>()
  for (const rel of listCandidateFiles(repoRoot)) {
    if (matchesAny(globs, rel)) files.set(rel, fs.readFileSync(path.join(repoRoot, rel)))
  }
  return { repoRoot, globs, allowNew: config.protectedAllowNew ?? [], files }
}

/** Revert edits, recreate deletions, remove new protected files (unless allowed by protectedAllowNew). */
export function restoreProtectedPaths(snap: ProtectedSnapshot | null): ProtectedRestoreResult {
  const result: ProtectedRestoreResult = { restored: [], removed: [] }
  if (!snap) return result
  for (const [rel, contents] of snap.files) {
    const abs = path.join(snap.repoRoot, rel)
    const exists = fs.existsSync(abs) && fs.statSync(abs).isFile()
    if (exists && fs.readFileSync(abs).equals(contents)) continue
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, contents)
    result.restored.push(rel)
  }
  for (const rel of listCandidateFiles(snap.repoRoot)) {
    if (snap.files.has(rel)) continue
    if (!matchesAny(snap.globs, rel) || matchesAny(snap.allowNew, rel)) continue
    fs.rmSync(path.join(snap.repoRoot, rel), { force: true })
    result.removed.push(rel)
  }
  return result
}

export function protectedChangedFiles(r: ProtectedRestoreResult): string[] {
  return [...r.restored, ...r.removed]
}

/**
 * Frozen-file failure that also reports protected tests/config the same visit touched,
 * so the worker hears about both instead of only the frozen loop files.
 */
export function withProtectedChanges(frozen: VerifyResult, r: ProtectedRestoreResult): VerifyResult {
  if (protectedChangedFiles(r).length === 0) return frozen
  const extra = protectedPathsVerifyResult(r)
  return { ...frozen, stderr: `${frozen.stderr}\n${extra.stderr}`, reason: `${frozen.reason} ${extra.reason}` }
}

export function protectedPathsVerifyResult(r: ProtectedRestoreResult): VerifyResult {
  const parts: string[] = []
  if (r.restored.length) parts.push(`restored: ${r.restored.join(', ')}`)
  if (r.removed.length) parts.push(`removed new files: ${r.removed.join(', ')}`)
  const list = parts.join('; ')
  return attachVerifyClass({
    complete: false,
    command: PROTECTED_PATHS_VERIFY_COMMAND,
    exitCode: 1,
    stdout: '',
    stderr: `Protected tests/config were modified (${list}). These are protected test/config files, not loop files.`,
    reason: `Worker edited protected tests/config (${list}). Reverted; this visit does not count as verify. Fix the code, not the protected tests.`,
  })
}
