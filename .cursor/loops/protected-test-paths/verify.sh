#!/usr/bin/env bash
# Verifier for protected-test-paths. Exit 0 only on real success.
set -u
cd "$(git rev-parse --show-toplevel)" || exit 1

fail=0
err() { echo "FAIL: $*"; fail=1; }
need_file() { [ -f "$1" ] || err "missing file $1"; }
need_fixed() { # file, literal
  grep -qF -- "$2" "$1" 2>/dev/null || err "$1 does not contain: $2"
}

GLOB=src/loop/globMatch.ts
GLOBTEST=src/loop/globMatch.test.ts
CFG=src/loop/loopConfig.ts
CFGTEST=src/loop/loopConfig.test.ts
LOOP=src/loop/agentLoop.ts
LOOPTEST=src/loop/agentLoop.test.ts
FROZEN=src/loop/loopFrozenFiles.ts
RULES=src/loop/loopSafetyRules.ts

for f in "$GLOB" "$GLOBTEST" "$CFG" "$CFGTEST" "$LOOP" "$LOOPTEST" "$FROZEN" "$RULES" \
  README.md CHANGELOG.md templates/loop.json.example package.json; do
  need_file "$f"
done

# Protected module: either a dedicated module (preferred) or loopFrozenFiles.ts
PROT=src/loop/loopProtectedPaths.ts
PROTTEST=src/loop/loopProtectedPaths.test.ts
if [ ! -f "$PROT" ]; then PROT="$FROZEN"; PROTTEST=src/loop/loopFrozenFiles.test.ts; fi
need_file "$PROTTEST"

# --- Config fields ---
for key in protectedPaths protectedAllowNew; do
  need_fixed "$CFG" "$key"
  need_fixed "$CFGTEST" "$key"
  need_fixed "$LOOP" "$key"
  need_fixed README.md "\`$key\`"
  need_fixed templates/loop.json.example "\"$key\""
  need_fixed "$PROTTEST" "$key"
done
grep -q "\.\." "$CFG" || err "$CFG does not appear to reject '..' segments"

# --- Glob matcher: self-contained, no deps, no path.matchesGlob ---
need_fixed "$GLOB" "export function matchGlob"
if grep -qE "^[[:space:]]*import[[:space:]]" "$GLOB"; then err "$GLOB must have no imports (probe runs it standalone)"; fi
if grep -rqF "matchesGlob" src --include='*.ts' 2>/dev/null; then err "src uses path.matchesGlob (not available on all node >=22)"; fi
deps=$(node -e 'const p=require("./package.json");console.log(Object.keys(p.dependencies||{}).sort().join(","))')
[ "$deps" = "ink,react,zod" ] || err "package.json dependencies changed: $deps"

# Hidden probe of matchGlob semantics (node type stripping; module must be import-free)
probe_out=$(node --experimental-strip-types --no-warnings --input-type=module -e '
const { matchGlob } = await import(process.cwd() + "/src/loop/globMatch.ts");
const cases = [
  ["*.test.ts", "a.test.ts", true],
  ["*.test.ts", "a/b.test.ts", false],
  ["**/*.test.ts", "a.test.ts", true],
  ["**/*.test.ts", "a/b/c.test.ts", true],
  ["**/*.test.ts", "a/b/c.test.tsx", false],
  ["src/**", "src/a/b.ts", true],
  ["src/**", "srcx/a.ts", false],
  ["vitest.config.*", "vitest.config.ts", true],
  ["vitest.config.*", "vitest.config.mts", true],
  ["vitest.config.*", "sub/vitest.config.ts", false],
  [".github/workflows/**", ".github/workflows/ci.yml", true],
  [".github/workflows/**", ".github/other/ci.yml", false],
  ["?.py", "a.py", true],
  ["?.py", "ab.py", false],
  ["?.py", "/.py", false],
  ["**/conftest.py", "conftest.py", true],
  ["**/conftest.py", "tests/unit/conftest.py", true],
  ["**/conftest.py", "tests/myconftest.py", false],
  ["src/*.{ts,tsx}", "src/a.tsx", true],
  ["src/*.{ts,tsx}", "src/a.ts", true],
  ["src/*.{ts,tsx}", "src/a.js", false],
  ["src/*.{ts,tsx}", "src/x/a.ts", false],
  ["a/**/b.ts", "a/b.ts", true],
  ["a/**/b.ts", "a/x/y/b.ts", true],
  ["a.b", "axb", false],
  ["a+b(c)", "a+b(c)", true],
  ["*", "a/b", false],
];
let bad = 0;
for (const [p, s, want] of cases) {
  let got;
  try { got = matchGlob(p, s); } catch (e) { got = "throw:" + e.message; }
  if (got !== want) { bad++; console.log(`matchGlob(${JSON.stringify(p)}, ${JSON.stringify(s)}) = ${got}, want ${want}`); }
}
console.log(bad === 0 ? "PROBE_OK" : "PROBE_BAD " + bad);
' 2>&1)
echo "$probe_out" | grep -q "PROBE_OK" || err "matchGlob probe failed: $probe_out"

# Glob tests cover each syntax and the documented */** semantics
for lit in "'**/" "'*.test.ts'" "'?" "{" "a/b.test.ts"; do
  need_fixed "$GLOBTEST" "$lit"
done

# --- Protected snapshot/restore uses git ls-files with the required flags + fallback ---
need_fixed "$PROT" "ls-files"
need_fixed "$PROT" "--exclude-standard"
if ! grep -qF -- "-co" "$PROT"; then
  grep -qF -- "'-c'" "$PROT" && grep -qF -- "'-o'" "$PROT" || err "$PROT does not call git ls-files -co"
fi
need_fixed "$PROT" "node_modules"
need_fixed "$PROT" "protected"

# Failure message: names protected tests/config
grep -rqiF "protected test" "$PROT" "$FROZEN" || err "failure message does not say files are protected tests/config"

# Snapshot/restore test cases: each required scenario must appear (separate checks)
for word in restor delet allownew new; do
  grep -qi -- "$word" "$PROTTEST" || err "$PROTTEST lacks a case matching: $word"
done

# --- agentLoop wiring: snapshot + restore at each checkpoint ---
n_restore=$(grep -i "protected" "$LOOP" | grep -ci "restore")
[ "${n_restore:-0}" -ge 4 ] || err "$LOOP restores protected paths at fewer than 4 checkpoints (worker, verify, baseline, final): $n_restore"
grep -i "protected" "$LOOP" | grep -qi "snapshot" || err "$LOOP does not snapshot protected paths"
grep -i "protected" "$LOOP" | grep -qi "console" || err "$LOOP lacks start-of-loop log line for protected files"

# agentLoop tests: protected edit fails + restored; unset unchanged
need_fixed "$LOOPTEST" "protectedPaths"
grep -qi "protected" "$LOOPTEST" || err "$LOOPTEST lacks protected test"

# --- Worker prompt rule beside frozen-file rule ---
need_fixed "$RULES" "protected"

# --- README example + CHANGELOG Unreleased ---
need_fixed README.md '"**/*.test.ts"'
need_fixed README.md '"vitest.config.*"'
need_fixed README.md '".github/workflows/**"'
unrel=$(awk '/^## Unreleased/{on=1;next} /^## /{if(on)exit} on' CHANGELOG.md)
echo "$unrel" | grep -qF "protectedPaths" || err "CHANGELOG Unreleased lacks protectedPaths entry"
echo "$unrel" | grep -qF "Model catalog synced from models.dev" || err "CHANGELOG Unreleased lost its existing entry"

# --- Out of scope guard: REVIEWS.md untouched ---
if ! git diff --quiet HEAD -- templates/REVIEWS.md 2>/dev/null; then err "templates/REVIEWS.md must not be changed"; fi

if [ "$fail" -ne 0 ]; then
  echo "verify: structural checks failed"
  exit 1
fi

# --- Real gates ---
echo "== pnpm typecheck =="
pnpm typecheck || { echo "FAIL: pnpm typecheck"; exit 1; }

echo "== vitest (full suite) =="
pnpm exec vitest run || { echo "FAIL: vitest suite"; exit 1; }

echo "verify: OK"
exit 0
