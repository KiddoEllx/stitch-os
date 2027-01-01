---
name: stitch-check
description: Run the relevant local STITCH OS checks and separate observed results from outstanding Windows and machine checks.
argument-hint: "[backend | frontend | rust | all | changed]"
disable-model-invocation: true
---
Run scoped verification in the main session. The user's scope is $ARGUMENTS. Treat this as a selector only. Never paste the argument into a command.

1. Read AGENTS.md, docs/DEVELOPMENT_STATUS.md and docs/TESTING.md. Check the repository root and working tree. For an empty or changed scope, use Git status and unstaged and staged diffs to identify affected areas. Include untracked source by name. For a clean tree without a specified target, report that and offer the available selectors. For project format or IPC changes include all affected languages.
2. Use only existing installed project tools. Run each applicable command separately from its documented directory, record its exit status and continue independent checks on failure. Do not install dependencies, modify source, update snapshots, reformat, commit, publish or change permissions. Ordinary build output and temporary test data are expected.
3. For backend, from backend use .venv/Scripts/python.exe on Windows or .venv/bin/python on Linux. Run that interpreter with each of `-m ruff check app tests benchmarks`, `-m ruff format --check app tests benchmarks` and `-m pytest -q`. The process tests need local loopback.
4. For frontend, from frontend use `npm.cmd run lint`, `.\node_modules\.bin\prettier.cmd --check src index.html vite.config.ts`, `npm.cmd test` and `npm.cmd run build`. On Linux substitute `npm` and `./node_modules/.bin/prettier`. Build includes type checking.
5. For Rust, from the root on a configured Windows machine run `node scripts/desktop.mjs cargo` followed separately by `fmt --check`, `check --locked`, `test --locked`, and `clippy --locked --all-targets -- -D warnings`. Mark missing prerequisites explicitly.
6. Keep interactive desktop tests and physical sew-outs separate. Do not launch tests/desktop.ps1 or tests/phase01.ps1 against a normal profile. For native changes identify an isolated follow-up from docs/TESTING.md. Cite the exact CI revision if using prior evidence.
7. Report the tested revision and local changes, commands, counts, first actionable error, skipped checks and reason. Check Git status again. Never equate a build, a generated DST or a mocked bridge with verified Windows or fabric behavior.
