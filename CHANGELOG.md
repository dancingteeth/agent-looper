---
tags:
  - documentation
  - releasing
  - agents
  - agentic_ai
  - type/app
---
# Changelog

Notable changes to `@dancingteeth/agent-looper`. Dates are UTC.

## 0.10.0 — 2026-12-28

Model catalog refresh and dependency security patches.

### Changed

- **Model catalog synced from models.dev.** OpenCode Go adds `deepseek-v4.1-flash-fast`, `glm-5.3-fast`, `kimi-k3.1-pro-fast`, `kimi-k3.2-flash` and `muse-ember-1.1`; delisted rows include `hy3`, `hy4-preview` and the OpenCode Go `muse-spark` contributor rows (still accepted when pinned, now unpriced). `costPreset: "minmax"` and the repo dogfood default move from Hy3 to `opencode-go/deepseek-v4.1-flash`.
- **Dependency security refresh.** Critical advisories are patched via overrides and the `vite` devDependency; the production dependency tree also clears the remaining highs (`zod` 4.6.7, `ws` 8.23.4, `es-toolkit` 1.54.0). `pnpm audit --prod` is clean.

## 0.9.1 — 2026-12-05

Protected test paths, and a model catalog refresh.

### New

- **`protectedPaths` / `protectedAllowNew`: protect the repo's own tests and test-runner config.** Globs in `loop.json` (`**`, `*`, `?`, `{a,b}`) select repo files the worker cannot change: edits are reverted, deletions recreated, new matching files removed, and the iteration fails with a message naming the protected files. `protectedAllowNew` permits new files only; files that existed at loop start stay protected. Unset = off, no git calls.

### Changed

- **Model catalog synced from models.dev.** New OpenCode Go rows include `hy4`, `hy4-flash`, `glm-5.4`, `kimi-k3.1-pro`, `minimax-m4`, `qwen4-max` and `step-5`; Cline Pass gains `kimi-k3.1-pro`, `minimax-m3.1-flash` and `muse-spark-1.3-contributor`. Delisted rows (among them `cline-pass/deepseek-v4-flash`, `opencode-go/glm-5.2`, `opencode-go/grok-4.6`, the 2.5/2.7 Kimi, MiMo and MiniMax rows and the old free previews) still run when pinned, but are unpriced: `$0` in reports, and budget caps reject them. Move `cline-pass/deepseek-v4-flash` to `cline-pass/deepseek-v4.1-flash`. `cline-pass/deepseek-v4-pro` list price drops to $0.66 / $1.98 per million.

## 0.9.0 — 2026-12-05

Baseline verify check, and Cursor is no longer a default anywhere.

### New

- **`baselineVerify`: refuse an untouched baseline that is already green.** Before iteration 1 of a fresh run, the harness runs `verify` once. If it is already green, `verify.sh` cannot tell done from not done, so the loop parks as `status: waiting` without calling the worker. Set `baselineVerify: "warn"` to log and continue, or `"off"` to skip the check. A loop dir whose `log.ndjson` already has an iteration record skips the check, and env-class baseline failures continue. Fresh runs pay one extra `verify` run up front; set `"off"` if yours is slow.

### Changed

- **Cursor is no longer a default.** A `loop.json` with no `runtime` and no `costPreset` now picks from detected runtimes (the `minmax` ladder) instead of falling back to Cursor, and refuses to start when nothing is detected. `minmax` / `balanced` no longer jump to a Cursor/Grok judge whenever Cursor is installed; Cursor is last in the judge ladder. `loopConfigSchema` (embed API) now requires `runtime`. Explicit `runtime: "cursor"` and `costPreset: "cursor"` still work.

## 0.8.7 — 2026-11-22

### New

- **`agent-loop-import`: run shadcn/improve plans as loops.** [shadcn/improve](https://github.com/shadcn/improve) writes `plans/NNN-slug.md` specs for cheaper models to execute. `agent-loop-import plans/001-x.md` turns one into a loop bundle: the plan's Done criteria become `verify.sh` checks, plus a scope check against the in-scope file list; criteria without a command go to the judge (`reviewGate` on); STOP conditions park the loop through a worker-written `STOP.md`; `setup.sh` parks it when in-scope files drifted since the plan's `Planned at` commit. Pointing it at `plans/` imports every open plan and writes `improve-batch/loop-batch.json` in dependency order. Mutating and network commands are never copied into `verify.sh`. Guide: [`docs/improve-import.md`](./docs/improve-import.md).

## 0.8.6 — 2026-11-12

DSH 0.2.1 compatibility, and a failed `agent-loop-prompt` run now shows why it failed.

### Fixes

- **DSH credentials preflight accepts layout v1.** DSH 0.2.1 `credentials-local` requires `version: 1` + `refs:` (what `dsh web` writes) and auto-migrates the old flat map. The 0.6.3 preflight still demanded the flat map, so every DSH loop with a `dsh web` store aborted before WORKER. `agent-check dsh` and `agent-loop run` now reject only what DSH itself refuses: a `version` other than unquoted `1`, non-POSIX or non-string `refs`, or a flat map DSH cannot migrate.
- **DSH loops require `DEEPSEEK_API_KEY` in the environment.** DSH 0.2.1 `--profile headless` mounts no credentials service, so a key stored in `~/.dsh/.credentials.yaml` never reaches the worker and the run died on iteration 1 with `MISSING_CREDENTIAL`. `agent-loop run` / `agent-loop-batch` / `agent-check dsh` now abort up front with an explanation.

### Prompt TUI

- **Done screen shows the failure reason.** On a failed run, `agent-loop-prompt` prints the `AGENT_LOOP_DONE` reason (or the last `failed:` line) and the `prompt-run.log` path, reading only this run's part of the log. `--plain` prints the same on stderr.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.8.6)

## 0.8.5 — 2026-11-01

Capable → efficient handoff, after [AgentBaton](https://arxiv.org/abs/2610.35959): start the loop on the strong model, hand off to a cheaper same-runtime model once the harness (not the worker) detects readiness.

### Headline

- **`handoffModel` + `handoffMinIteration` in `loop.json`** — opt-in one-time capable → efficient handoff. Each iteration the harness checks readiness via `detectHandoffReadiness()` (workspace artifact present, real product feedback observed, remaining work localized) and latches onto the cheaper model for all remaining iterations. Escalation (`escalateModel` on stagnation/fault) still applies on top; Cursor workers stay pinned (no handoff). Unset by default — existing loops behave exactly as before.
- **Budget caps cover the handoff model** — `maxCostUsd` now rejects an unpriced `handoffModel` at parse time, same as worker/`escalateModel`, so the cap cannot silently stop being enforced after handoff.
- **Dogfood loop** — [`.cursor/loops/agentbaton-handoff/`](https://github.com/dancingteeth/agent-looper/tree/main/.cursor/loops/agentbaton-handoff) (`opencode-go/qwen3.7-plus` → `opencode-go/deepseek-v4.1-flash`) with `verify.sh` gate.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.8.5)

## 0.8.4 — 2026-10-25

Two small steals from [humanlayer/humanlayer](https://github.com/humanlayer/humanlayer).

### Headline

- **Research map blind to GOAL** — `templates/RESEARCH.example.md` and the unknowns preflight now say to write `RESEARCH.md` in two passes: turn GOAL into neutral questions about how the code works today, then answer them without reading GOAL or the ticket. A map written toward the wanted change finds what it expects.
- **DSH plugin 0.1.2: no filtered check output** — the DSH bash guard denies `verify.sh`, test, typecheck, or lint output piped straight into `head`/`tail`/`grep`/`sed`/`awk` (the cut hides the failure and costs an iteration). `| tee <file>` and filtering the saved file stay allowed. Toggle with `blockCheckOutputFilter` (default `true`). The guard's shell splitter no longer breaks `2>&1` at the ampersand.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.8.4)

## 0.8.3 — 2026-10-21

npm 0.8.2 no longer crashes without `@cursor/sdk`; verify output goes to a sidecar log by default; judge and worker faults park instead of crashing; Harness² ideas: `## Facts`, deliverables, opt-in lessons and stall probes.

### Headline

- **Lazy optional peers** — the CLI no longer statically imports `@cursor/sdk` (or other runtime SDKs) at startup. `agent-loop --version`, `--help`, `agent-loop-init`, and `agent-check` for a non-Cursor runtime work with only `@dancingteeth/agent-looper` installed. Selecting a runtime whose SDK is missing fails with an actionable install line (`Runtime "cursor" needs @cursor/sdk: pnpm add -D @cursor/sdk`) instead of `ERR_MODULE_NOT_FOUND`. This fixes the 0.8.2 crash when `@cursor/sdk` is not installed. ([#44](https://github.com/dancingteeth/agent-looper/pull/44))
- **Behaviour change: verify sidecar by default** — `verifyLogMode` now defaults to `sidecar` (was `inline`). Full verify output is written under `<loop-dir>/verify-logs/` (gitignore `verify-logs/` in consumer repos); the worker prompt gets a tail-biased preview plus path. Opt into `inline` to paste capture only. In-memory capture uses head+tail with a middle elision marker (not head-only truncation). ([#45](https://github.com/dancingteeth/agent-looper/pull/45))
- **Parked runs keep exit `2`** — every waiting park (budget, verify environment, judge down, transient worker cap, stall-probe restore failure) exits `2` in the CLI, the same as an incomplete run (per Paul); no separate exit code. ([#45](https://github.com/dancingteeth/agent-looper/pull/45))
- **Judge failures park the run** — when the review gate is on and the primary judge errors, the harness classifies the fault, retries once, then tries `reviewSecondary` as fallback primary (merge secondary skipped for that verdict). If both fail, the run parks (`status: waiting`, CLI exit `2`, failure domain `review_judge_failed`) instead of hard-failing like a verify miss. ([#45](https://github.com/dancingteeth/agent-looper/pull/45))
- **Transient worker SDK errors** — classify worker faults (connection stalled, `status=error`, timeouts, 5xx/rate-limit vs fatal auth/config). Retry on the next iteration with session recycle and backoff; preserve the working tree; log failure context; retain partial Cursor usage when the SDK reported it. Cap consecutive transients (`maxConsecutiveTransientAgentErrors`, default 3) then park (`agent_transient_exhausted`). ([#45](https://github.com/dancingteeth/agent-looper/pull/45))
- **Billing token breakdown on green runs** — run log and `run-report.md` sum uncached input, output, and cache read/write across worker and judge sessions, with per-role rows. List vs billed cost semantics unchanged. Cursor SDK runs mark cache splits as **unknown** (not zero). ([#45](https://github.com/dancingteeth/agent-looper/pull/45))
- **Expected tool-error stats** — `log.ndjson` and `run-report.md` aggregate `tool_end` errors and plain-text tool-call stalls per runtime/model for workers and judges. ([#45](https://github.com/dancingteeth/agent-looper/pull/45))
- **Secondary review errors** — a failed optional `reviewSecondary` merge session is logged and noted in `review.md`; the primary verdict alone decides completion. ([#45](https://github.com/dancingteeth/agent-looper/pull/45))
- **CI: npm pack smoke** — packs the tarball, installs it in a temp project with zero optional peers, and asserts `--version` / `--help` plus the friendly missing-SDK error; also checks OpenCode-only peers without `@cursor/sdk`. ([#44](https://github.com/dancingteeth/agent-looper/pull/44))

### Harness² ideas

- **`## Facts` block** — the stable prompt head states the verifier command exactly as configured (not trimmed) and the deliverables, on its own line after the rules; without either, the head is byte-identical to before. ([#46](https://github.com/dancingteeth/agent-looper/pull/46))
- **Plain-text tool-call warning + safety rule 7** — when the previous worker reply wrote tool calls as plain text instead of calling tools, the next prompt's volatile tail warns about it; safety rule 7 tells workers to use the tool interface. ([#46](https://github.com/dancingteeth/agent-looper/pull/46))
- **`deliverables`** — optional repo-relative paths in `loop.json`; worker prompts state them in `## Facts`, and the harness nudges the worker before verify when files are missing or empty (`deliverableNudges`, default `2`). ([#46](https://github.com/dancingteeth/agent-looper/pull/46))
- **Deliverables confined to the repo** — `deliverables` must be repo-relative: absolute paths and `..` escapes are rejected when `loop.json` is parsed, so the deliverable check and nudges never look outside the repo. Worker faults during a deliverable nudge go through the same fault path as the main worker call (transient classification, escalation, parking). ([#46](https://github.com/dancingteeth/agent-looper/pull/46))
- **Fix: HTTP/2 `CANCEL` crash** — a Connect-node `http/2 stream closed with error code CANCEL (0x8)` rejection nobody awaited (Cursor runtime) is now treated as a detached HTTP/2 transport error instead of crashing the process. ([#46](https://github.com/dancingteeth/agent-looper/pull/46))
- **`lessons.md`** — **opt-in** (`"lessons": true`; default `false`). After a green verifier run, the harness writes deduped verify gotchas to the loop bundle; the next run injects them before `## Workspace (git)`. Gotchas are the most informative lines of each failure overcome (failing `[verify]` step + `FAIL`/error lines, stderr first; banner, progress and summary lines skipped; at most 3 lines of 240 chars per failure, 6000 chars per file). Verifier output is stored and injected as a fenced block labelled as data, not instructions (the fence is longer than any backtick run in the output). Workers cannot edit the file (frozen). ([#47](https://github.com/dancingteeth/agent-looper/pull/47))
- **`stallProbes`** — opt-in (`false` by default): on the first hard stall at `escalateAfterStagnation`, run two sequential probe workers with different prompt sections, snapshot/restore the git workspace between them, keep whichever verify result goes green or moves the failure fingerprint, log `probe: { variant, kept }`, then allow model escalation on later stalls. Disabled when `stagnationThreshold` is `0`. Restore puts back the branch (a probe's `git checkout -b` / detached HEAD) and HEAD (a probe's own commits are soft-reset; an unrelated HEAD is refused), restores `.gitignore` files and `info/exclude` first, and never deletes a path the snapshot's ignore rules ignore. A failed restore parks the run (`status: waiting`, failure domain `stall_probe_restore_failed`) with the restore error and the probe's original error. ([#47](https://github.com/dancingteeth/agent-looper/pull/47))
  - **Snapshot limits:** ignored files (`.env`, `node_modules/`, local data) are **not** saved in the snapshot — restore leaves them as they are rather than restoring them. Not safe with concurrent writers: restore reverts *every* change made in the worktree during the probe round (your editor, another loop, another process's commits), not only the probe's. Run one loop per worktree and don't edit it while probes run.

## 0.8.2 — 2026-10-20

Quieter `agent-loop run` startup.

### Headline

- **`run` lints only its own loop** — every run used to re-lint every `verify.sh` under `.cursor/loops/`, so unrelated old loops printed "scoreboard looks gameable" warnings on each start. `run` now checks only the bundle it is running. `agent-loop-doctor` still scans every loop.
- **One Telegram warning, not two** — a missing bot token showed up both as a repo-profile warning and as the run's own preflight failure. `run` now reports it once, from the preflight. `doctor` still shows the profile warning.
- **OpenCode plugin 0.1.6** — the run skill tells the model that `execute` code on 2.x can call plugin tools but has no `tools.shell`.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.8.2)

## 0.8.1 — 2026-10-20

Two fixes from a live OpenCode run.

### Headline

- **`check-running-loops` sees package-bin grinds** — the heartbeat only searched for the text `agent-loop run`, but a grind started through a package bin (`pnpm exec`, an `agent:loop` script, the OpenCode plugin's `agent_loop_start`) shows up as `node …/@dancingteeth/agent-looper/dist/cli/run.js`. So it reported `processes: NONE` for a live loop. It now matches that path too and lists each PID once. Repos that copied the skill with `agent-loop-init` keep the old script under `.cursor/skills/` and `.agents/skills/` until init runs again. OpenCode plugin 0.1.5 bundles the fixed script.
- **`agent-loop --version`, and unknown flags are errors** — any unrecognised `--flag` used to be folded into the loop dir, so `agent-loop --version` tried to load a bundle named `--version`, and a typo like `--max-iteration 3` did the same. `--version` now prints the package version, and other unknown options fail with `Unknown option …` plus the usage text.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.8.1)

## 0.8.0 — 2026-10-20

**Breaking:** with `reviewRuntime` unset, the judge now runs on the worker's own runtime. There is no Cursor default judge any more.

### Headline

- **The judge follows the worker** — leave `reviewRuntime` unset and the judge uses the worker's runtime with that runtime's judge model: OpenCode → `opencode-go/deepseek-v4-pro`, Claude → `opus`, Codex → `gpt-5.6-sol`, DSH → V4 Pro, Muse → PAYG Spark, Cursor → `grok-4.7`. Cline and Pi judge with the same model as the worker unless you set `reviewModel`. Before, an unset judge silently meant Cursor, so an OpenCode, Claude, or Codex loop with no Cursor key died at preflight on `CURSOR_API_KEY` for a judge nobody had picked. The rule lives in one helper, `effectiveReviewRuntime`, used by the resolver, the credential preflight, config merging, meta-review, and the run log.
- **Setup wizard** — the judge question now pre-selects the worker's runtime, not Cursor.
- **Meta-review** — without `--review-runtime`, it judges on the repo's `defaults.reviewRuntime`, else `defaults.runtime`.

### Migrating

- **To keep a Cursor judge, say so:** add `"reviewRuntime": "cursor"` to `loop.json` or to `.cursor/agent-loop.repo.json` `defaults`. This matters for non-Cursor workers whose `reviewRuntime` was unset. A Cline Pass worker used to get Composer 2.5 this way, and an explicit Cursor judge on Cline still defaults to Composer 2.5.
- **Embed API:** `resolveReviewAgent` follows the same rule. `resolveReviewModel` stays Cursor-only, so it now throws for a non-Cursor worker without `reviewRuntime: "cursor"`. Use `resolveReviewAgent` instead.
- **Supported line is 0.8.x** (`SECURITY.md`).

OpenCode plugin 0.1.4 ships the updated `review-gate` skill wording.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.8.0)

## 0.7.7 — 2026-10-20

A run that dies before the worker now opens its HITL checkpoint instead of throwing. The OpenCode plugin (0.1.3) can start loops whose keys live in Doppler.

### Headline

- **Fatal runs open their HITL task again** — the fatal path put the full multi-line error (for example `Missing credentials …`) in the Taskwarrior title, and the 500-character `hitlCheck` limit threw `ZodError: too_big`, so no checkpoint was created at all. HITL titles are now folded to one line and cut to fit. Task creation and task lookup share the same formatting, so they still match. `hitlCheck` in `loop.json` keeps its 500-character limit.
- **OpenCode plugin 0.1.3: `agent_loop_start` works with Doppler-style keys** — the grind inherits the OpenCode server environment, which rarely holds `CURSOR_API_KEY`, so loops died at preflight. The tool now launches via the `launchPrefix` plugin option, else the repo's `agent:loop` package script through the repo's package manager (the usual home of `doppler run -- agent-loop run`), else plain `agent-loop run`.
- **OpenCode plugin 0.1.3: background shell runs are allowed on 2.x** — the guard now only blocks foreground `agent-loop run`. A 2.x `background: true` shell job outlives the tool timeout, so it no longer counts as a mistake.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.7.7)

## 0.7.6 — 2026-10-19

Docs and package metadata only. No runtime changes.

### Headline

- **The README no longer reads as Cursor-only** — the hero (also the npm page) led with "If you already loop in Cursor" and an `@cursor/sdk` quickstart, kept from launch. It now leads with what the harness does and every supported runtime (Cursor, Claude Code, Codex, OpenCode, Cline, Pi, DSH, Muse). The quickstart picks worker and judge with `agent-loop-setup` and names each runtime's SDK or CLI.
- **npm description and keywords** — the description matches the new hero, and the package has keywords for the first time, so it shows up in npm search for `claude-code`, `codex`, `opencode`, and similar.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.7.6)

## 0.7.5 — 2026-10-19

OpenCode gets a companion plugin, and harness workers can tell it apart from your own sessions.

### Headline

- **OpenCode companion plugin** — new package [`@dancingteeth/opencode-agent-looper`](https://www.npmjs.com/package/@dancingteeth/opencode-agent-looper) (`plugins/opencode-agent-looper/`), for OpenCode 1.x and 2.x from one default export. Install it with `opencode plugin add @dancingteeth/opencode-agent-looper` on 2.x, or under the `plugin` key in `opencode.json` on 1.x. It ships the `design-loop` / `review-gate` / `check-running-loops` / `run-loop-in-opencode` skills, `agent_loop_start` (runs `agent-loop run` detached so the shell timeout cannot kill it), `agent_loop_status` (reads the `AGENT_LOOP_DONE` JSON, so a capped or failed run is not reported as complete), and a guard that rejects a foreground `agent-loop run` in the shell tool.
- **`AGENT_LOOP_WORKER=1` on harness-spawned `opencode serve`** — with the plugin installed globally, a `runtime: opencode` worker or judge keeps only the guard. It is not given tools to start nested grinds.
- **`agent-loop-init` ignores `opencode-grind.log` / `opencode-grind.pid`** — the plugin writes them in the loop dir. Repos initialised before 0.7.5 keep their existing ignore block; add the two lines by hand.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.7.5)

## 0.7.4 — 2026-10-19

`runtime: opencode` works with the OpenCode 2.x CLI. A repo without a local `opencode-ai` pin used to fall back to a 2.x `opencode` on PATH and time out at server start.

### Headline

- **OpenCode 2.x support** — the harness runs `opencode --version` on the resolved binary (repo `node_modules/opencode-ai` first, then PATH) and talks to a 2.x server through `@opencode/client`; 1.x keeps `@opencode-ai/sdk` unchanged. 2.x replaced the server API (Basic auth, new routes, `session.execution.*` instead of `session.idle`), so the 1.x SDK cannot drive it. With a 2.x CLI, add `pnpm add -D @opencode/client`; without it the loop fails with that install hint instead of a 30s timeout.
- **2.x provider keys use OpenCode's credential store** — OpenCode migrates v1 `auth.json` on first boot; `OPENCODE_API_KEY` / `OPENROUTER_API_KEY` / `AI_GATEWAY_API_KEY` are added once, not on every run.
- **`agent-check opencode` does a real serve handshake** — it starts a throwaway server and makes one authenticated call with the matching client, so an SDK/CLI mismatch fails the check instead of the first loop. It used to pass on `opencode --version` alone.
- **`opencode-go/kimi-k3` is back on the Go catalog** — the 0.7.2 exclusion was wrong: OpenCode Go does offer Kimi K3. The slug returns to `OPENCODE_GO_LOOP_MODELS` and the pricing map ($3/$15, cache-read $0.30), so the setup wizard offers it again and budget caps price it. `EXCLUDED_MODEL_SLUGS` stays as the escape hatch, now empty.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.7.4)

## 0.7.3 — 2026-10-15

The OpenCode Go catalog re-syncs to models.dev: the deprecated DeepSeek V4 Flash rows drop out, two new rows arrive, and `pnpm sync:models:check` goes green again.

### Headline

- **Go drops the deprecated Flash slugs** — models.dev now marks `opencode-go/deepseek-v4-flash` and `opencode-go/deepseek-v4-flash-vision-exp` as `deprecated`, so the sync leaves them out. Go slugs stay soft-gated by shape: a loop still pinned to either one keeps running, but the slug is unpriced (`$0` in the report) and budget caps reject it as an unpriced worker or escalate model. Move to `opencode-go/deepseek-v4.1-flash` (the default) or `opencode-go/deepseek-v4-pro`.
- **Go adds `gemini-4-argon-contributor` and hosted-$0 `cat-jam-free`** — Gemini 4 Argon is contributor tier at $4/$20 with a 1M context; Cat Jam is text-only reasoning with tool calling at $0. Both show up in the setup wizard with prepared blurbs. Neither is a worker or judge default, and minmax still skips Gemini.
- **`pnpm sync:models:check` is green** — it had reported drift since the last catalog commit (`cat-jam-free` / `gemini-4-argon-contributor` in, deprecated Flash slugs out).

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.7.3)

## 0.7.2 — 2026-10-14

The OpenCode Go catalog stops offering Kimi K3, and the models.dev sync gains a curated exclusion list so the weekly re-sync cannot put the slug back.

### Headline

- **`opencode-go/kimi-k3` is off the Go catalog** — OpenCode Go does not offer Kimi K3, but models.dev still publishes it, so every `pnpm sync:models` run (and the weekly CI PR) would keep re-adding it. A new `EXCLUDED_MODEL_SLUGS` set in `scripts/sync-model-catalog.mjs` drops a slug from both the model list and the pricing map, so `agent-loop-doctor` sees no stale price row. Cline Pass keeps `cline-pass/kimi-k3`, and Go slugs stay soft-gated by shape — a loop already pinned to `opencode-go/kimi-k3` still runs, it is just no longer offered in the setup wizard.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.7.2)

## 0.7.1 — 2026-10-12

Claude alias pricing tracks the CLI's per-endpoint alias map (Haiku 5.5 / Sonnet 5.5 / Opus 5.5 on the Anthropic API), DSH / Codex / OpenRouter list prices re-sync to models.dev, and the OpenCode Go catalog picks up the new rows.

### Headline

- **Claude alias pricing tracks the CLI per endpoint** — on the Anthropic API, `haiku` resolves to Haiku 5.5 ($0.10/$0.50), `sonnet` to Sonnet 5.5 (cache-read 0.1), and `opus` to Opus 5.5 ($4/$20). Estimates still priced the 4.5/5-era rates, so `maxCostUsd` could stop haiku loops ~10x early. On Bedrock / Vertex (`CLAUDE_CODE_USE_BEDROCK` / `CLAUDE_CODE_USE_VERTEX`), `haiku` and `sonnet` still resolve to 4.5, and estimates price them accordingly.
- **OpenCode Go catalog re-sync (models.dev)** — Go adds `claude-haiku-5-5`, `space-bunny` (replaces the delisted `space-bunny-free`), and hosted-$0 `longcat-2.5-preview-free` / `step-5-preview-free`; drops delisted `glm-5.1`, `kimi-k2.6`, `qwen3.6-plus`, `qwen3.7-max` (`kimi-k2.6` stays on Cline Pass). Defaults unchanged — Flash 4.1 worker, `qwen3.7-plus` escalate, V4 Pro judge, minmax stays Hy3.
- **DSH / Codex / OpenRouter list prices re-synced** — DSH `deepseek-flash` 0.15/0.6 and `deepseek-v4-pro` 0.66/1.98 (were 0.14/0.28 and 0.435/0.87); Codex Luna 0.2/1.2, Terra 2/12, Sol 4/20; OpenRouter `deepseek/deepseek-chat` 0.32/0.89 (was 0.14/0.28 — estimates ran ~2x low, so caps bit late).
- **Pi escalate is `openrouter/qwen/qwen3-coder-next`** — OpenRouter delisted `qwen/qwen3-coder-plus`; coder-next is its successor tier. Cline-credits escalate keeps `qwen/qwen3-coder-plus`.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.7.1)

## 0.7.0 — 2026-09-25

Cursor judge is Grok 4.7, DeepSeek Flash defaults are 4.1, and the Go / Cline Pass catalogs pick up the new models.dev rows.

### Headline

- **Cursor judge is Grok 4.7** — `reviewModel` defaults to `grok-4.7` when the worker is Cursor. `grok-4.6` and `grok-4.5` stay allowed. Composer 2.5 is still the only Cursor worker.
- **DeepSeek Flash defaults are 4.1** — DSH worker `deepseek-official/deepseek-flash`, OpenCode Go `opencode-go/deepseek-v4.1-flash`, Cline Pass `cline-pass/deepseek-v4.1-flash`. Previous `deepseek-v4-flash` stays allowed. Go minmax stays Hy3.
- **Claude aliases track the CLI** — `opus` / `sonnet` / `fable` follow Claude Code latest-per-family (Opus 5, Sonnet 5, Fable 5.1 on 2.1.273). List-price estimates match those ids. Opus 5.5 is on the Cursor SDK catalog; the `claude` runtime does not offer it until the CLI does.
- **Codex lists `gpt-6-astra`** — optional, not the default judge (`gpt-5.6-sol` stays).

### Also

- **OpenCode Go / Cline Pass catalog** — `pnpm sync:models` picks up Grok 4.7, GPT-6 Luna, MiMo V2.6 Flash/Pro, and Space Bunny Free from models.dev.
- **Error discovery between runs** — label a diverse sample of `.cursor/loop-exports/` before adding a `verify.sh` / `REVIEWS.md` check. Procedure in `docs/unknowns-preflight.md`; `design-loop` and meta-review point at it. Freeze during a run is unchanged.
- Supported line: **0.7.x**.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.7.0)

## 0.6.3 — 2026-09-21

DSH wrapped credentials abort before WORKER — quoting `version` is not enough.

### Headline

- **DSH wrapped credentials abort before WORKER** — `~/.dsh/.credentials.yaml` must be a flat `KEY: "string"` map. A wrapped store (`version` / `refs` / `records`) or YAML integer (`version: 1`) now fails `agent-check dsh` and `agent-loop run` before spawning headless. Quoting `version` is not enough. The harness does not rewrite that file.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.6.3)

## 0.6.2 — 2026-09-21

Cursor loops no longer inherit OpenCode escalate from repo defaults; scaffold judges stop when the spec exists; DSH credentials `version` must be a quoted string.

### Headline

- **Cursor loops no longer inherit OpenCode `escalateModel`** — repo `defaults` that pin Go minmax (`opencode-go/qwen3.7-plus`) are dropped when `loop.json` sets `runtime: "cursor"`. Composer worker + another judge still uses `reviewRuntime` / `reviewModel`, not `escalateModel`. Invalid Cursor slugs now say whether the field is the worker, the hung-worker fallback, or the judge.
- **`agent-loop-prompt` scaffold stops when the spec exists** — 10-minute wall (not 45m); abort as soon as `GOAL.md` + `verify.sh` pass freeze; prompt forbids `tsc`/`vitest`/`vite` and copying sibling loops.
- **DSH credentials `version` must be a string** — a YAML integer `version: 1` now fails headless boot (`credentials-local`). The harness prints a one-line fix instead of the Node stack. Quote it as `version: "1"`.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.6.2)

## 0.6.1 — 2026-09-15

Frozen-file creation guard, models.dev catalog + pricing, and soft-gated Go / Cline Pass slugs.

### Headline

- **Frozen files also cover creation** — a worker that *adds* a frozen basename (`setup.sh`, `RESEARCH.md`, …) that did not exist at loop start now has it removed on restore and the visit fails, closing the cross-run persistence path where a planted `setup.sh` would be auto-selected by the next `agent-loop run`.
- **Model catalog from models.dev** — `pnpm sync:models` regenerates `OPENCODE_GO_LOOP_MODELS`, `CLINE_PASS_LOOP_MODELS`, and pricing from https://models.dev/api.json; weekly CI PR via `sync-models.yml`. Go / Cline Pass `costUsd` / `maxCostUsd` follow the new rows (some list prices are higher than the old hand table).
- **Soft-gate unknown Go / Cline Pass slugs** — well-formed `opencode-go/<id>` and `cline-pass/<id>` slugs parse even when absent from the curated catalog; unpriced models warn at loop start and report `$0` cost. `maxCostUsd` rejects worker or `escalateModel` slugs with no pricing row.

### Also

- Per-runtime defaults, model-shape validation, and capability flags live in one `RUNTIME_SPEC` table. Invalid-model errors now read `Invalid <field> "<slug>" for <runtimeField> "<runtime>". <hint>`; the zod issue path comes from the typed `AgentModelError.field`. Public exports from `loopAgentConfig` are unchanged.
- DSH companion bash guard documented as a best-effort tripwire (not a sandbox); README states the shell-trust default is warn-and-run.
- Supported line: **0.6.x**.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.6.1)

## 0.6.0 — 2026-09-11

Single-screen setup wizard, DeepSeek 4.1 Flash on the DSH runtime, a hardened DSH companion guard, and harness control-plane gates.

### Headline

- **Single-screen setup wizard** — one persistent Ink render shows the recap plus the current question instead of appending a block per prompt. Back re-asks one step; the review screen re-asks one row and keeps the rest, dropping disabled-branch answers (Telegram, Taskwarrior UUID). A re-asked row starts on your previous answer, so Enter keeps it. `--plain` / `--answers` unchanged.
- **DeepSeek 4.1 Flash on the DSH runtime** — `deepseek-official/deepseek-flash` (the DSH `DeepSeek-V41-Flash` catalog row, image-capable by default) joins the setup menu, usage pricing, and [`docs/dsh-runtime.md`](./docs/dsh-runtime.md). The pinned `deepseek-v4-flash` stays the DSH worker default; opt in per loop.
- **DSH companion guard hardening** (`@dancingteeth/dsh-agent-looper`) — the bash guard denies *foreground* grind launches: `agent-loop run` and bare `agent-loop <loop-dir>`, `agent-loop-batch`, `node dist/cli/run.js` / `./dist/cli/run.js`, and `tsx src/cli/run.ts`, whether started via `npx` / `pnpm exec` / `pnpm agent-loop` / `node_modules/.bin`, behind `doppler run … --`, `sudo -u`, `env -i`, `timeout`, or `nice`, inside subshells or `if` / `then` bodies, through `$()` / backtick substitution or `bash -c` / `-lc` / `--login -c`, or in executed heredocs. It also blocks secret copy-outs (`cp` / `mv` / `rsync` / `install`, `< file` redirects) and env dumps (`doppler run … -- env` / `printenv`, `doppler configure`), while allowing commands that merely *mention* the CLI (`rg`, `git log --grep`, `sed`, single-quoted text, doc-writing heredocs). Registrations are released through `ctx.effect`, and CI now compiles the plugin.
- **Env vs product verify** — `verify.sh` exit `75` (`EX_TEMPFAIL`), exit `127` (command not found), or a `VERIFY_CLASS=env` line parks the loop (`status: waiting`, HITL) instead of sending another worker. Other non-zero exits stay product failures and keep iterating. `VerifyResult.verifyClass` is `ok` \| `product` \| `env`. `deriveLoopRunStatus` maps env-class `lastVerify` / failed `setup` to `waiting`.
- **Harness setup** — optional `loop.json` `setup`, or `setup.sh` beside `GOAL.md`. Runs once, awaited, before the first worker. Evidence in `setup.log` / `run-report.md`. Failure does not spawn a worker and restores frozen spec files if setup mutated them.
- **Frozen files** — after each visit the harness restores `GOAL.md`, `loop.json`, `verify.sh`, `VERIFY.skill.md`, `RESEARCH.md`, `PERMISSIONS.md`, and `setup.sh` if a worker edited them, and fails that visit.

### Also

- Guard false positives fixed: reading or editing text that contains `agent-loop run` no longer gets denied, `$()` / backticks inside single quotes are treated as text, and `agent-loop watch` / `command -v agent-loop` stay allowed.
- A missing `skillsDir` warns through `ctx.logger` instead of silently registering zero skills.
- Both frozen guard probes (44 + 66 cases) run in the DSH plugin loop's `verify.sh`; the plugin's unit tests run in `pnpm test`.
- `agent-loop-batch` lists each loop's `verify` / `finalVerify` / `setup` in the shell-trust warning (same gate as a single `agent-loop run`).
- Judge prompts fence the goal, diff stat, and `REVIEWS.md` as data, so instructions injected into them cannot steer the verdict.
- With `reviewGate` on, the configured secondary judge always runs instead of being skipped on a primary PASS.
- Log-append, Cline usage, and OpenCode permission-reply failures are logged instead of thrown or swallowed.
- Supported line: **0.6.x**.

## 0.5.0 — 2026-09-04

Fix-until-green with a prompt TUI, Claude Code as a first-class runtime, list-vs-billed spend, and a documented embed contract.

### Headline

- **`agent-loop-prompt`** — Ink TUI: type an idea; the **judge** (not the worker) drafts `GOAL.md` + `verify.sh`; freeze lint rejects gameable greps; confirm; existing watch TUI grinds. Optional `preview` after green is trust-gated and is **not** executed by `agent-loop run`. Resume lines keep Doppler when the shell was started that way.
- **Claude Code worker and judge** — `runtime: claude` / `reviewRuntime: claude` spawn PATH `claude -p` once per outer iteration under `--safe-mode` (CLI 2.1.169+). No `CLAUDE.md`, hooks, plugins, MCP, skills, or auto-memory. `--no-session-persistence` plus `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`. Child unsets `ANTHROPIC_API_KEY` so print mode uses Claude Code login, not Console pay-per-token. Worker default sonnet (escalate opus); Claude judge default opus. Not on `costPreset` minmax. No `@anthropic-ai/claude-agent-sdk` on the CLI package. See [`docs/claude-runtime.md`](./docs/claude-runtime.md).
- **List vs billed spend** — Watch and run-report show **list** (public API rates, including prompt-cache read/write) and **billed** (runtime invoice). Subscription quota `$0` is billed `$0`, not free; `maxCostUsd` uses billed when PAYG and list when the invoice is `$0`. DSH headless usage is parsed from session JSONL (including logs that grow in place).
- **Embed contract + security policy** — [`docs/embed-api.md`](./docs/embed-api.md) names stable vs experimental exports, Portal-storable shapes, ADE composition, and a hard-to-rewrite bill of materials. `AgentLoopPhase` / `AgentLoopPhaseEvent` are re-exported from the package entry. [`SECURITY.md`](./SECURITY.md): `security@dancingteeth.net` and GitHub private vulnerability reporting. Supported line: **0.5.x** only.

### Also

- OpenRouter `:free` slugs as valid OpenCode BYOK worker ids; setup labels hosted-$0 stacks.
- Review gate treats `BLOCKERS` with an empty list as unparseable, not a silent pass. Verify spawn buffer no longer kills a passing oversized log.
- Hosts can pass `workerSession` into `runAgentLoop` (still disposed at end of run).
- Muse Spark **1.3** is the setup/docs default (1.2 stays as a prior pick). Contributor vs PAYG is billing, not a worker/judge pair.
- Watch TUI: live assistant stream + pid pulse; OpenCode tools in the run report; `check-running-loops` distinguishes alive / stale / hung / dead / done.
- OpenCode skill preflight relinks or drops dangling `~/.agents/skills` symlinks after Cursor plugin-cache rotations.
- Competitive-steal planning notes are gitignored and no longer ship in the tarball.
- Publish CI runs on Node **22.15** (DSH `zlib.zstd*`).

### Compatibility

- Claude Code **2.1.169+** required for `runtime: claude`.
- Default `costPreset` is still minmax.
- Phase events stay **Experimental** (no `schemaVersion` yet). No thin-core `package.json` export subpath.
- Pre-0.5.0 lines are unsupported for security fixes.

[npm](https://www.npmjs.com/package/@dancingteeth/agent-looper) · [tag](https://github.com/dancingteeth/agent-looper/releases/tag/v0.5.0)
