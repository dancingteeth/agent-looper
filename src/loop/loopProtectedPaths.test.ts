import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { frozenFilesVerifyResult } from './loopFrozenFiles.js'
import {
  protectedPathsVerifyResult,
  withProtectedChanges,
  restoreProtectedPaths,
  snapshotProtectedPaths,
} from './loopProtectedPaths.js'

describe('loopProtectedPaths', () => {
  let dir: string
  const w = (rel: string, body: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), body)
  }
  const r = (rel: string) => fs.readFileSync(path.join(dir, rel), 'utf8')

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loop-protected-'))
    w('a.test.ts', 'orig\n')
    w('src/x.ts', 'code\n')
    w('node_modules/pkg/y.test.ts', 'dep\n')
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('is off with no protectedPaths', () => {
    expect(snapshotProtectedPaths(dir, {})).toBeNull()
    expect(snapshotProtectedPaths(dir, { protectedPaths: [] })).toBeNull()
    expect(restoreProtectedPaths(null)).toEqual({ restored: [], removed: [] })
  })

  it('restores an edited protected file and leaves others alone', () => {
    const snap = snapshotProtectedPaths(dir, { protectedPaths: ['**/*.test.ts'] })
    expect([...snap!.files.keys()]).toEqual(['a.test.ts'])
    w('a.test.ts', 'gamed\n')
    w('src/x.ts', 'edited\n')
    const res = restoreProtectedPaths(snap)
    expect(res.restored).toEqual(['a.test.ts'])
    expect(r('a.test.ts')).toBe('orig\n')
    expect(r('src/x.ts')).toBe('edited\n')
  })

  it('recreates a deleted protected file', () => {
    const snap = snapshotProtectedPaths(dir, { protectedPaths: ['**/*.test.ts'] })
    fs.rmSync(path.join(dir, 'a.test.ts'))
    expect(restoreProtectedPaths(snap).restored).toEqual(['a.test.ts'])
    expect(r('a.test.ts')).toBe('orig\n')
  })

  it('removes a new protected file', () => {
    const snap = snapshotProtectedPaths(dir, { protectedPaths: ['**/*.test.ts'] })
    w('b.test.ts', 'new\n')
    const res = restoreProtectedPaths(snap)
    expect(res.removed).toEqual(['b.test.ts'])
    expect(fs.existsSync(path.join(dir, 'b.test.ts'))).toBe(false)
    const v = protectedPathsVerifyResult(res)
    expect(v.complete).toBe(false)
    expect(v.reason).toMatch(/protected/)
    expect(v.reason).toContain('b.test.ts')
  })

  it('keeps a new file under protectedAllowNew', () => {
    const snap = snapshotProtectedPaths(dir, {
      protectedPaths: ['**/*.test.ts'],
      protectedAllowNew: ['**/*.test.ts'],
    })
    w('b.test.ts', 'new\n')
    const res = restoreProtectedPaths(snap)
    expect(res).toEqual({ restored: [], removed: [] })
    expect(r('b.test.ts')).toBe('new\n')
  })

  it('still restores an edit of a pre-existing file under protectedAllowNew', () => {
    const snap = snapshotProtectedPaths(dir, {
      protectedPaths: ['**/*.test.ts'],
      protectedAllowNew: ['**/*.test.ts'],
    })
    w('a.test.ts', 'gamed\n')
    expect(restoreProtectedPaths(snap).restored).toEqual(['a.test.ts'])
    expect(r('a.test.ts')).toBe('orig\n')
  })
})

describe('withProtectedChanges', () => {
  it('keeps a frozen-only failure unchanged', () => {
    const frozen = frozenFilesVerifyResult(['loop/GOAL.md'])
    expect(withProtectedChanges(frozen, { restored: [], removed: [] })).toBe(frozen)
  })

  it('names protected files alongside frozen ones', () => {
    const frozen = frozenFilesVerifyResult(['loop/GOAL.md'])
    const v = withProtectedChanges(frozen, { restored: ['src/a.test.ts'], removed: [] })
    expect(v.complete).toBe(false)
    expect(v.reason).toContain('loop/GOAL.md')
    expect(v.reason).toContain('src/a.test.ts')
    expect(v.stderr).toContain('protected')
  })
})
