# Baseline verify control ("nop" control)

## Outcome

The harness refuses to treat an untouched baseline as success. Today `src/loop/agentLoop.ts`
only runs verify after the worker, so a `verify.sh` that already exits 0 on the untouched
repo "succeeds" on iteration 1 with a meaningless scoreboard. Static freeze lint
(`src/loop/verifyScriptLint.ts`) cannot catch this.

After this change:

- After `setup.sh` succeeds and frozen files are snapshotted, and **before iteration 1**, the
  harness runs the configured verify once (command mode; for `verifyMode: "skill"` it runs the
  verify command if one is configured, otherwise skips with a log line).
- Frozen files are restored after this baseline verify run, exactly as after a normal verify.
- **Green baseline** (verify complete) with `baselineVerify: "park"` (default): the worker is
  never invoked. The run ends through the existing waiting/park path with `status: "waiting"`
  and a clear reason, e.g. `verify already green on the untouched baseline — verify.sh cannot
  tell done from not done; tighten it or set baselineVerify: "off"`. No new status value.
- **Red baseline**: continue normally, logging one line (`baseline verify red — ok`).
- **Env failure** (`isEnvVerifyFailure`) on the baseline: keep today's behaviour — do not park
  here, just continue.
- `baselineVerify: "warn"`: green baseline is logged and the loop continues.
- `baselineVerify: "off"`: the baseline verify is not run at all.
- Resumed runs (existing run with prior iterations) never run the baseline check.
- New `loop.json` field `baselineVerify: "park" | "warn" | "off"` is parsed/validated in
  `src/loop/loopConfig.ts` alongside the other fields; unknown values are rejected; default is
  `"park"`.
- Decision logic lives in a small pure module `src/loop/loopBaselineVerify.ts` (testable without
  spawning agents) and is wired into `agentLoop.ts`.
- Unit tests (vitest):
  - `src/loop/loopConfig.test.ts` (or equivalent): default, each of the three values, invalid value rejected.
  - `src/loop/loopBaselineVerify.test.ts`: pure decision logic.
  - `src/loop/agentLoop.test.ts` (following existing runtime mocks): green baseline parks with
    no worker call; red baseline proceeds; warn proceeds; off skips the baseline verify call;
    resume skips the baseline check.
- Docs: a short `baselineVerify` section in `README.md` or the relevant `docs/` page, plus a
  `CHANGELOG.md` "Unreleased" entry. Update loop.json templates/JSON schema if the repo has one.
- No unrelated files are touched.

## Acceptance criteria

1. `src/loop/loopBaselineVerify.ts` exists and exports the decision logic; `agentLoop.ts` imports it.
2. `loopConfig.ts` parses `baselineVerify` with values `park`, `warn`, `off`, default `park`, rejecting others.
3. Tests named above exist and cover every listed case; they pass.
4. README/docs mention `baselineVerify` and all three values; CHANGELOG has an Unreleased entry mentioning it.
5. `pnpm typecheck` passes and the full `vitest run` suite passes.

Success is determined only by the verifier in loop.json (`bash .cursor/loops/baseline-verify-control/verify.sh`).

## Finish line

- **Outcome:** a loop whose verify is already green on the untouched baseline parks as
  `waiting` before any worker call (default), with `warn`/`off` escape hatches; resumes unaffected.
- **Scoreboard:** `verify.sh` exits 0 (structural checks + typecheck + full vitest).
- **Permission:** edit only `src/`, tests, `README.md`/`docs/`, `CHANGELOG.md`, and loop.json
  templates/schema if present. Do not edit this loop's GOAL.md, verify.sh, loop.json. No
  destructive git, no commits/pushes unless asked, no release/version bump.
- **Budget:** `maxIterations` in loop.json (8). If stuck, stop and report rather than weaken tests.
