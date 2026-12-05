import { describe, expect, it } from 'vitest'
import { matchGlob } from './globMatch.js'

describe('matchGlob', () => {
  it('* stays inside one segment', () => {
    expect(matchGlob('*.test.ts', 'a.test.ts')).toBe(true)
    expect(matchGlob('*.test.ts', 'a/b.test.ts')).toBe(false)
    expect(matchGlob('vitest.config.*', 'vitest.config.mts')).toBe(true)
    expect(matchGlob('vitest.config.*', 'sub/vitest.config.ts')).toBe(false)
  })
  it('** crosses segments, including zero', () => {
    expect(matchGlob('**/*.test.ts', 'a.test.ts')).toBe(true)
    expect(matchGlob('**/*.test.ts', 'a/b/c.test.ts')).toBe(true)
    expect(matchGlob('**/*.test.ts', 'a/b/c.test.tsx')).toBe(false)
    expect(matchGlob('src/**', 'src/a/b.ts')).toBe(true)
    expect(matchGlob('src/**', 'srcx/a.ts')).toBe(false)
    expect(matchGlob('a/**/b.ts', 'a/b.ts')).toBe(true)
    expect(matchGlob('a/**/b.ts', 'a/x/y/b.ts')).toBe(true)
  })
  it('? matches one non-slash char', () => {
    expect(matchGlob('?.py', 'a.py')).toBe(true)
    expect(matchGlob('?.py', 'ab.py')).toBe(false)
    expect(matchGlob('?.py', '/.py')).toBe(false)
  })
  it('{a,b} alternatives', () => {
    expect(matchGlob('src/*.{ts,tsx}', 'src/a.tsx')).toBe(true)
    expect(matchGlob('src/*.{ts,tsx}', 'src/a.js')).toBe(false)
    expect(matchGlob('src/*.{ts,tsx}', 'src/x/a.ts')).toBe(false)
  })
  it('escapes regex metacharacters', () => {
    expect(matchGlob('a.b', 'axb')).toBe(false)
    expect(matchGlob('a+b(c)', 'a+b(c)')).toBe(true)
    expect(matchGlob('.github/workflows/**', '.github/workflows/ci.yml')).toBe(true)
    expect(matchGlob('*', 'a/b')).toBe(false)
  })
})
