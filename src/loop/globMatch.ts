/**
 * Minimal glob matcher for repo-relative, posix-separated paths. Self-contained (no imports).
 *
 * Syntax:
 * - `*`  matches any run of characters within one path segment (never crosses `/`).
 * - `?`  matches exactly one character that is not `/`.
 * - `**` matches across any number of segments, including zero. `**\/x` matches `x` and `a/b/x`;
 *        `a/**` matches everything under `a/`.
 * - `{a,b}` matches either alternative (alternatives may contain other glob syntax).
 *
 * So `*.test.ts` matches `a.test.ts` but NOT `a/b.test.ts`, while `**\/*.test.ts` matches both.
 */

function expandBraces(pattern: string): string[] {
  const open = pattern.indexOf('{')
  if (open === -1) return [pattern]
  let depth = 0
  let close = -1
  const commas: number[] = []
  for (let i = open; i < pattern.length; i++) {
    const ch = pattern[i]
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        close = i
        break
      }
    } else if (ch === ',' && depth === 1) commas.push(i)
  }
  if (close === -1) return [pattern]
  const head = pattern.slice(0, open)
  const tail = pattern.slice(close + 1)
  const bounds = [open, ...commas, close]
  const out: string[] = []
  for (let i = 0; i < bounds.length - 1; i++) {
    const alt = pattern.slice(bounds[i]! + 1, bounds[i + 1])
    out.push(...expandBraces(head + alt + tail))
  }
  return out
}

function toRegExp(pattern: string): RegExp {
  let re = ''
  let i = 0
  while (i < pattern.length) {
    const ch = pattern[i]!
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        const atSegStart = i === 0 || pattern[i - 1] === '/'
        if (atSegStart && pattern[i + 2] === '/') {
          re += '(?:.*/)?'
          i += 3
        } else {
          re += '.*'
          i += 2
        }
      } else {
        re += '[^/]*'
        i++
      }
    } else if (ch === '?') {
      re += '[^/]'
      i++
    } else {
      re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&')
      i++
    }
  }
  return new RegExp(`^${re}$`)
}

export function matchGlob(pattern: string, relPath: string): boolean {
  return expandBraces(pattern).some((p) => toRegExp(p).test(relPath))
}
