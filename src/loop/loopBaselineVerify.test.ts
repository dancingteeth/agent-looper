import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  BASELINE_GREEN_PARK_REASON,
  decideBaselineVerify,
  hasPriorIterations,
  shouldRunBaselineVerify,
} from './loopBaselineVerify.js'

describe('hasPriorIterations', () => {
  const write = (text: string): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baseline-log-'))
    const file = path.join(dir, 'log.ndjson')
    fs.writeFileSync(file, text)
    return file
  }

  it('is false when the log does not exist', () => {
    expect(hasPriorIterations(path.join(os.tmpdir(), 'no-such-dir', 'log.ndjson'))).toBe(false)
  })

  it('is false for an empty log or one without iteration records', () => {
    expect(hasPriorIterations(write(''))).toBe(false)
    expect(hasPriorIterations(write('{"at":"x","kind":"setup"}\nnot json\n'))).toBe(false)
  })

  it('is true once an iteration record exists', () => {
    expect(hasPriorIterations(write('garbage\n{"at":"x","iteration":1,"verify":{}}\n'))).toBe(true)
  })
})
import { VERIFY_CLASS_ENV } from './verifyClass.js'
import type { VerifyResult } from './loopVerify.js'

const base = { command: 'v', exitCode: 0, stdout: '', stderr: '', reason: '' }
const green: VerifyResult = { ...base, complete: true }
const red: VerifyResult = { ...base, complete: false, exitCode: 1 }
const env: VerifyResult = { ...base, complete: false, exitCode: 1, verifyClass: VERIFY_CLASS_ENV }

describe('decideBaselineVerify', () => {
  it('parks on green in park mode', () => {
    expect(decideBaselineVerify('park', green)).toEqual({
      action: 'park',
      reason: BASELINE_GREEN_PARK_REASON,
    })
    expect(BASELINE_GREEN_PARK_REASON).toMatch(/untouched baseline/)
  })
  it('continues on green in warn mode', () => {
    expect(decideBaselineVerify('warn', green).action).toBe('continue')
  })
  it('continues on red', () => {
    expect(decideBaselineVerify('park', red)).toEqual({
      action: 'continue',
      log: 'baseline verify red — ok',
    })
  })
  it('continues on env failure', () => {
    expect(decideBaselineVerify('park', env).action).toBe('continue')
  })
})

describe('shouldRunBaselineVerify', () => {
  const ok = { mode: 'park' as const, resumed: false, hasVerifyCommand: true }
  it('runs for park/warn on a fresh run', () => {
    expect(shouldRunBaselineVerify(ok)).toBe(true)
    expect(shouldRunBaselineVerify({ ...ok, mode: 'warn' })).toBe(true)
  })
  it('skips for off, resume, or no command', () => {
    expect(shouldRunBaselineVerify({ ...ok, mode: 'off' })).toBe(false)
    expect(shouldRunBaselineVerify({ ...ok, resumed: true })).toBe(false)
    expect(shouldRunBaselineVerify({ ...ok, hasVerifyCommand: false })).toBe(false)
  })
})
