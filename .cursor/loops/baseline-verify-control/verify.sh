#!/usr/bin/env bash
# Verifier for baseline-verify-control. Exit 0 only on real success.
set -u
cd "$(git rev-parse --show-toplevel)" || exit 1

fail=0
err() { echo "FAIL: $*"; fail=1; }
need_file() { [ -f "$1" ] || err "missing file $1"; }
need_fixed() { # file, literal
  grep -qF -- "$2" "$1" 2>/dev/null || err "$1 does not contain: $2"
}

MOD=src/loop/loopBaselineVerify.ts
MODTEST=src/loop/loopBaselineVerify.test.ts
CFG=src/loop/loopConfig.ts
CFGTEST=src/loop/loopConfig.test.ts
LOOP=src/loop/agentLoop.ts
LOOPTEST=src/loop/agentLoop.test.ts

for f in "$MOD" "$MODTEST" "$CFG" "$CFGTEST" "$LOOP" "$LOOPTEST" README.md CHANGELOG.md; do
  need_file "$f"
done

# Pure module wired into the loop
need_fixed "$LOOP" "loopBaselineVerify"
need_fixed "$LOOP" "baselineVerify"
need_fixed "$LOOP" "isEnvVerifyFailure"
need_fixed "$LOOP" "baseline verify red"
need_fixed "$MOD" "export "

# Config parses every value
need_fixed "$CFG" "baselineVerify"
for v in park warn off; do
  need_fixed "$CFG" "'$v'"
done

# Config tests cover every value + rejection
need_fixed "$CFGTEST" "baselineVerify"
for v in park warn off; do
  grep -q "baselineVerify.*$v" "$CFGTEST" 2>/dev/null || err "$CFGTEST lacks a baselineVerify '$v' case"
done

# Loop behaviour tests: each mode exercised in agentLoop.test.ts
need_fixed "$LOOPTEST" "baselineVerify"
for v in warn off; do
  grep -q "baselineVerify.*$v" "$LOOPTEST" 2>/dev/null || err "$LOOPTEST lacks a baselineVerify '$v' case"
done
need_fixed "$LOOPTEST" "waiting"

# Park reason text
grep -rqF "untouched baseline" src/loop 2>/dev/null || err "park reason mentioning 'untouched baseline' not found in src/loop"

# Docs
docs_hit=0
grep -qF "baselineVerify" README.md && docs_hit=1
[ "$docs_hit" = 1 ] || { grep -rqF "baselineVerify" docs 2>/dev/null && docs_hit=1; }
[ "$docs_hit" = 1 ] || err "baselineVerify not documented in README.md or docs/"

# CHANGELOG Unreleased entry mentions baselineVerify (before first released heading)
awk '/^## /{ if (seen) exit; if ($0 ~ /Unreleased/) {seen=1; next} } seen' CHANGELOG.md \
  | grep -qF "baselineVerify" || err "CHANGELOG.md Unreleased section lacks baselineVerify"

if [ "$fail" != 0 ]; then
  echo "structural checks failed"; exit 1
fi

echo "--- targeted tests"
npx vitest run "$MODTEST" "$CFGTEST" "$LOOPTEST" || { echo "FAIL: targeted vitest"; exit 1; }

echo "--- typecheck"
pnpm typecheck || { echo "FAIL: typecheck"; exit 1; }

echo "--- full vitest"
npx vitest run || { echo "FAIL: full vitest suite"; exit 1; }

echo "OK: baseline verify control complete"
exit 0
