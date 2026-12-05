# Goal: protected test paths (`protectedPaths` / `protectedAllowNew`)

## Outcome

A worker can no longer get to green by editing, deleting or adding the repo's own tests
or test-runner config. The harness already protects its own loop files
(`src/loop/loopFrozenFiles.ts`: snapshot after setup in `src/loop/agentLoop.ts`, restore
after worker / verify / baseline verify, iteration fails via `frozenFilesVerifyResult`).
This loop extends that same mechanism to repo files chosen by glob in `loop.json`.

Idea credit: relai-ai/agent-eval-loop ("existing tests and test-runner config are
protected; editing them to get green counts against the agent").

### Required behaviour

1. **Config** (`src/loop/loopConfig.ts`, tested in `src/loop/loopConfig.test.ts`):
   two new optional `loop.json` fields
   - `protectedPaths`: array of non-empty, repo-relative glob strings.
   - `protectedAllowNew`: array of non-empty, repo-relative glob strings.
   - Absolute paths (`/x`, `C:\x`) and any `..` segment are rejected with a clear error.
   - Unset or `[]` = feature off: zero behaviour change, **no git calls**.
2. **Glob matcher** — new file `src/loop/globMatch.ts`, **self-contained (no imports at
   all)**, exporting `matchGlob(pattern: string, relPath: string): boolean`.
   - Supports `**`, `*`, `?`, `{a,b}`; posix separators; matched against repo-relative paths.
   - `*` and `?` never cross `/`; `**` crosses any number of segments (including zero,
     so `**/*.test.ts` matches `a.test.ts` and `a/b/c.test.ts`). `*.test.ts` matches
     `a.test.ts` but **not** `a/b.test.ts`. Document this in the module's doc comment.
   - No new dependencies (`package.json` deps stay ink, react, zod). Do not use
     `path.matchesGlob`. Tested in `src/loop/globMatch.test.ts` (each syntax + negatives).
3. **Protected snapshot / restore** — new module `src/loop/loopProtectedPaths.ts`
   (tests in `src/loop/loopProtectedPaths.test.ts`), or an extension of
   `loopFrozenFiles.ts` that keeps protected logic clearly separated:
   - Candidate files: `git ls-files -co --exclude-standard` from the repo root
     (tracked + untracked-not-ignored). Non-git repo fallback: recursive walk that skips
     `node_modules` and `.git`.
   - Every candidate matching `protectedPaths` at snapshot time is protected:
     edited → restored; deleted → recreated; iteration fails.
   - A **new** file matching `protectedPaths` is removed and fails the iteration,
     unless it matches `protectedAllowNew` (then it is kept, no failure).
   - `protectedAllowNew` only allows **additions**: edits/deletes of files that existed at
     snapshot time stay protected.
   - Failure result reuses / extends the `frozenFilesVerifyResult` path; its message
     **names the restored/removed files** and says they are **protected tests/config**,
     not loop files (must contain the word `protected`).
4. **Wiring** (`src/loop/agentLoop.ts`): snapshot at the same points frozen files are
   snapshotted (after `setup.sh` succeeds, re-snapshot after setup like today); check/restore
   at the same points (after the worker, after verify, after the baseline verify, and the
   final verify). Log one line at loop start when active: the number of protected files
   and the globs.
5. **Worker is told**: `src/loop/loopSafetyRules.ts` (beside the frozen-files rule) gains a
   line, only when `protectedPaths` is set, listing the globs and saying edits there are
   reverted and fail the iteration. Unset → prompt text unchanged.
6. **Tests (vitest)**: glob matcher; config parsing (default off, valid arrays, absolute and
   `..` rejected); snapshot/restore (edit restored, delete recreated, new protected file
   removed, new file under `protectedAllowNew` kept, edit of a pre-existing file under
   `protectedAllowNew` still restored); agentLoop wiring in `src/loop/agentLoop.test.ts`
   (worker edits a protected file → iteration fails with the protected message and file is
   restored; unset → unchanged behaviour). Follow how existing agentLoop tests mock runtimes.
7. **Docs**: README `loop.json` table rows for `protectedPaths` and `protectedAllowNew` with
   the example `["**/*.test.ts", "vitest.config.*", ".github/workflows/**"]` and
   `protectedAllowNew` `["**/*.test.ts"]`; same fields in `templates/loop.json.example`;
   a `CHANGELOG.md` entry under the existing `## Unreleased` section (keep its existing
   models.dev entry).

### Out of scope

A "restorePaths" mode, changing `templates/REVIEWS.md`, auto-detecting test globs,
unrelated refactors.

## Acceptance criteria

- `bash .cursor/loops/protected-test-paths/verify.sh` exits 0. It checks: required files and
  symbols exist; the glob matcher behaves correctly on a hidden probe (run directly with
  Node's type stripping, so `globMatch.ts` must have no imports); no new dependencies; docs
  and CHANGELOG entries; the required test cases are present; `pnpm typecheck` passes;
  the full `vitest run` suite passes.
- No existing test is deleted or weakened to get green.

Success is determined only by the verifier in loop.json.

## Finish line

- **Outcome**: protected test paths work as described above, end to end, with tests.
- **Scoreboard**: `verify.sh` exit 0.
- **Permission**: edit only `src/`, `README.md`, `templates/loop.json.example`, `CHANGELOG.md`.
  Do not touch loop files, `templates/REVIEWS.md`, `package.json` deps, or unrelated code.
- **Budget**: `maxIterations` in loop.json (8).
