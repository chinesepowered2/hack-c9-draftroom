# JetBrains tools in Draft Room: what each one did, with evidence

Everything below is checkable in this repository or in the run logs it links. No claim without a log.

## Junie (main builder, headless CLI)

- Junie CLI 26.12.2 (4327.4), installed from junie.jetbrains.com, authenticated with the owner's
  JUNIE_API_KEY (JetBrains AI Ultimate).
- Model: **gemini-4-neon** (Gemini 4 Neon) pinned on every run, `--effort high` for build tasks,
  never a mix.* preset; the model rule excluded Anthropic, with one disclosed exception: Junie's
  built-in `--review` agent ignored `--model` during milestone 2 and used Claude internally
  (see docs/air-usage.md and the R2 entry in docs/junie-log.md). All build runs used Neon, later
  the Fireworks Nexus fallback. `junie list-models` output: `docs/list-models-stage0.json`.
- Junie writes the application code: pipeline, rules engine, web app, tests. The conductor (Qwen Code on the
  VM) plans tasks, writes prompts with acceptance tests, reviews every diff and runs the checks.
- Evidence: `docs/junie-log.md` (every run: task, model, session id, files, tests, tokens, cost),
  `.junie/rules/` (domain rules Junie reads), `.junie/models/nexus.json` (fallback profile), `AGENTS.md`
  (Junie's guidelines). Per-prompt usage logs live in `~/.junie/logs/log-prompt-*.log` on the VM.
- Statistics (updated at each milestone): see `docs/junie-log.md` totals.

## PyCharm 2026.3.1 (pipeline IDE) + built-in MCP server

- Runs on the VM under Xvfb, project open at the repo root, uv Python 3.13 interpreter configured.
- Its **built-in MCP server** (streamable HTTP, port 64462) is enabled; the conductor and Junie connect as
  MCP clients (`.junie/mcp/mcp.json`, committed, no secrets).
- Real MCP calls by the conductor (logged as they happen):
  - 2026-12-16 01:56 `get_project_modules` -> hack-c9-draftroom, draftroom (PYTHON_MODULE)
  - 2026-12-16 01:56 `git_status` -> branch main, 26 entries during T1 build
  - 2026-12-16 02:02 `open_file_in_editor` -> pipeline/src/draftroom/db.py
  - 2026-12-16 02:02 `execute_terminal_command` -> `junie list-models` inside the IDE terminal
    (footage: `demo/footage/ide-junie-terminal.mp4`, rendered media is git-ignored)
  - 2026-12-16 02:03 `execute_terminal_command` -> `junie --version && uv run pytest -q` in the IDE terminal
- Inspection profile committed: `.idea/inspectionProfiles/Project_Default.xml` (+ shareable `.idea/` files).

## WebStorm 2026.3.1 (web IDE, headless)

- GUI requires license activation (owner login pending, `docs/needs-user.md` item 3).
- Headless `inspect.sh` verified at stage 0 (RC 0, XML reports); first findings fixed (workflow schema
  collision renamed to `qodana-scan.yml`, a grammar nit in the build log). `format.sh` verified too.
- Junie task T3 runs `inspect.sh` on `web/` and fixes findings as part of its acceptance.

## Air CLI

- Installed from download.jetbrains.com/air-cli. Login requires the owner's browser approval
  (`docs/needs-user.md` item 1); until then Junie runs directly on JUNIE_API_KEY.
- Once logged in: `air agents add junie`, `air limit` after milestones, `air gateway log` metadata to
  `docs/air-usage.md`. Analytics checkbox left off (GRID opt-out).

## Qodana

- `qodana.yaml` (free Python community linter, qodana.recommended profile) + GitHub Actions workflow
  `.github/workflows/qodana-scan.yml`, no token needed. Runs on every push to main; results linked from
  the Actions tab once green.

## DataGrip 2026.3.1

- Installed; GUI also license-gated. Planned (if activation happens): open the derived DuckDB read-only
  for a clip of the aggregate tables, with a committed data source definition and no data.