# About Agent Looper

Agent Looper (`@dancingteeth/agent-looper`, CLI `agent-loop`) is an open-source fix-until-green harness for people who already loop in a coding agent and are tired of being the verify step. Your agent writes a frozen `GOAL.md` and a deterministic check. A fresh worker implements toward that goal. Shell verify is the exit. An optional judge (`reviewGate`) only sends blockers back into the loop. Leave `reviewRuntime` unset and the judge runs on the worker's own runtime (not Cursor by default); set `reviewRuntime` to `cursor` for a Cursor judge.

The project is MIT-licensed, inspectable, and runtime-agnostic: Cursor, Cline, OpenCode, Pi, Codex, DSH, Muse, and Claude. Models stay whoever you already pay. What you own is the loop — frozen goal, measurable `verify.sh`, sparse `REVIEWS.md` / `AGENTS.md`, and orchestration that keeps workers fresh and spend bounded.

Agent Looper is made by Paul Zgordan (dancingteeth), who also writes at The Vacuum Cleaner Gets Smart and ships other tools under the dancingteeth name. This site is the product landing for the harness, not a company brochure.

- Product: https://looper.dancingteeth.net/
- Source: https://github.com/dancingteeth/agent-looper
- npm: https://www.npmjs.com/package/@dancingteeth/agent-looper
- Changelog (0.10.0): https://github.com/dancingteeth/agent-looper/blob/main/CHANGELOG.md
- Author: https://dancingteeth.net/
