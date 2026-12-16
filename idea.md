# Draft Room: project brief

Build **Draft Room**, a Fearless Draft preparation and series-planning platform for Cloud9's League of Legends
coaches, for Category 2 of the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026. It replaces draft spreadsheets
with one tool:
- opponent pick and ban tendencies, with evidence
- a Bo3 and Bo5 draft simulator that tracks Fearless champion lockouts across the series
- recommendations, with the reason for each
- a live win-probability bar as the draft unfolds

Read this whole brief before starting. It is the only context you get.

You are the conductor agent (Qwen Code) running on a Linux VM, and you drive Junie to write the code. "The owner" is the person who gave you this brief.

## 1. The hackathon

- **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026** (Devpost `cloud9`, cloud9.devpost.com). Submissions close
  **Tue Jan 12 2027, 11:00 AM PT**. Judging Jan 27 to Feb 3; winners about Feb 8. About 3,500 registrants. Online.
- **Category 2 (LoL): Macro Scouting & Draft Management System.** Best of category: $6,000, a GDC 2027 ticket with
  flight and hotel, a JetBrains All Products Pack, GRID media package, Cloud9 gift card. Runner-up: $2,000 plus
  extras. **Bonus prize** "Best AI-Powered Workflow Story": $1,000 (one winner across all categories). A project can
  win one category prize and one bonus prize.
- **Eligibility gate:** the project must be built with at least one JetBrains tool: a JetBrains IDE (IntelliJ IDEA,
  PyCharm, WebStorm, Rider, DataGrip), JetBrains Air (app, IDE plugin, web or CLI) or the AI coding agent Junie. Other
  editors and agents may be used alongside. See section 5.
- **Judging criteria:**
  - **Technological Implementation:** "How thoroughly and skillfully does the project use JetBrains tools? Does the
    project reflect genuine effort and a working, non-trivial implementation?"
  - **Design:** "Does the project deliver a complete, coherent product experience, not just a technical proof of
    concept?"
  - **Potential Impact:** "Does the project make a credible, specific case for solving a real problem for a real
    audience, and does the solution actually address that problem based on what's demonstrated?"
  - **Quality of the Idea:** "How creative and novel is the concept and does the project differ from existing
    concepts?"
  - **Presentation:** "Does the video clearly demonstrate the project working end-to-end? Does the pitch communicate
    what problem is solved, who it's for, and why it matters?"
- **Judges** include **Cloud9's League of Legends head coach**, Cloud9's CEO, assistant GM, VP of business development
  and technology, software engineering manager, AI engineer, events manager, and JetBrains engineers and marketers. A
  professional head coach will look at every recommendation: it must make sense to an expert, and each one must show
  its evidence.
- **What the host asked for in Category 2 (quoted from the Submission Specifics page):**
  - Build "a competitive League of Legends coaching platform ... that helps Cloud9's coaches eliminate spreadsheet
    chaos and elevate draft preparation." Coaches "deal with tracking opponent macro strategies, warding tendencies,
    and massive amounts of pick/ban data."
  - Two featured blueprints: an **Automated Macro Scouting Tool** and a **Modular Draft Organizer supporting Fearless
    Draft rules**. We build the draft organizer as the core, with tendency analysis and macro context supporting it.
  - Core capabilities: "Draft Tendency Analysis & Recommendations" (champion pools, patch data, recent game history,
    opponent pick/ban patterns, "optimal C9-specific draft strategies"); "Modular Draft Organizer (Fearless Draft
    Ready)" that "simulates and tracks pick/ban phases and supports current Fearless Draft rules, accounting for
    shrinking champion pools in Game 3 or Game 5 scenarios"; "Supporting Macro Context" such as "jungle pathing
    tendencies and early-game objective setups" to support draft insights.
  - Next level: "Data-Backed 'How to Win' Insights" (their example: "Opponent X picks Sejuani 70% of the time in Game
    1. If we ban Sejuani, their Fearless Draft win-rate in Game 2 drops by 15%. Recommend banning Sejuani early.") and
    "Live Draft Winrate Impact: Display a real-time, predicted win-rate percentage based on the current draft state".
  - Judges look for how the tool supports Cloud9 draft preparation and answers: "What pick/ban tendencies repeat most
    often for this opponent?" and "How does the opponent's draft strategy shift in a Fearless Draft Game 3, 4, or 5
    scenario?"
- **Submission needs:** a working project link (a website for us), a public code repository with an open-source
  LICENSE file at the root (committing `.idea`, `.junie` or `.air` folders is encouraged as evidence), a text
  description that names each JetBrains tool and what it did, a methodology write-up, a public YouTube demo video of
  **3 minutes or less**, the category, and optionally the bonus prize link.

## 2. The product

**The problem.** Pro coaching staffs prepare drafts in spreadsheets: opponent champion pools per player, priority
picks per patch, ban patterns per side, and plans for every game of a series. Fearless Draft has made this much
harder. A champion played earlier in the series cannot be played again, so every pick in game 1 changes what is
possible in games 2 to 5 for both teams, and the plans branch quickly. Spreadsheets cannot track this, and they never
show how strong the evidence behind a habit is.

**The solution.** Draft Room is one place where a coach scouts an opponent, plans a whole series under Fearless rules,
and rehearses the draft with live recommendations and a win-probability bar, every number backed by GRID data.

### 2.1 Views (one coherent app with a team and series context bar at the top)

1. **Opponent scout.** For a chosen team, patch range and event:
   - Ban patterns by side and phase: first-phase bans B1 to B3, second-phase bans, and target bans (bans aimed at a
     specific player's pool).
   - First-pick priority by side.
   - Champion pools per player and role: games, win rate, recency, comfort score.
   - Flex picks, and how often each one ends up in each role.
   - **Fearless shift:** how their picks and bans change from game 1 to games 3, 4 and 5 of a series.
   - Every cell shows "n" and a recency weight. Habits below the minimum sample are badged as low sample, never
     hidden silently.
2. **Draft board (simulator).** The full pro draft order (ban phase 1, pick phase 1, ban phase 2, pick phase 2;
   20 actions, side-aware) for a Bo1, Bo3 or Bo5 series.
   - **Fearless rules engine:** tracks every champion locked out by earlier games and greys it out with a "played in
     G2 by C9" tag. Shows each player's **remaining pool** shrinking across the series, and warns when a key player is
     down to fewer than N comfort picks.
   - The rule variants are configurable. Default to the rule used in Cloud9's 2026 LCS matches: check the data, where
     reuse across games of a series shows which variant applies. Record the answer in `docs/methodology.md`.
   - Draft by clicking or typing the champion name, with undo and redo and keyboard shortcuts. Fast enough to use live
     during a scrim.
3. **Series planner.** Plan games 1 to 5 as a tree: "if we lose G1 on red, in G2 we ...". Each node is a planned
   draft, with notes and the projected pools remaining. Save and load plans locally (browser storage plus JSON export
   and import, no server). Printable series sheet.
4. **Recommendations.** At every step of the draft board, rank the next bans or picks for Cloud9 with a one-line
   reason and the evidence. Reasons include:
   - opponent priority and comfort
   - denial value across the remaining Fearless series (taking or banning a champion now drains their future pools)
   - the effect on the win probability
   - Cloud9's own comfort
   - counter-pick risk (champions still open to the opponent that beat the current pick)

   **The judges' example, made real:** generate "how to win" cards in the form "Opponent picks X in 70% of game 1s
   (n=..). When X was unavailable, their game 2 win rate was ..% (n=..). Ban X early." Compute these from the data,
   and show the sample size and the confidence interval.
5. **Live win probability.** A bar that updates after every pick, with the change from the last action ("+3.1% after
   Azir"). The model is trained on GRID games, with features such as:
   - team strength (an Elo-style rating from series results, time-decayed)
   - side
   - champion strength per patch window with shrinkage
   - player comfort on the champion (games and results from the data)
   - simple composition features, from champion class tags and damage profile (use Riot Data Dragon static data for
     the tags; fetch it in the pipeline, keep it out of git, and credit it)

   Use a calibrated, interpretable model (regularized logistic regression or gradient boosting with calibration).
   Evaluate it on later games held out by time, and report accuracy, log loss, Brier score and a calibration plot in
   `docs/methodology.md`. Show an uncertainty band in the UI. The data is small (about 1,700 games), so be honest in
   the methodology and never overstate. The bar must still feel useful and stable, never jumpy.
6. **Macro context** (supporting the draft, in a side panel):
   - The opponent jungler's first clear path, from positions in the first 3 to 4 minutes, drawn on a simplified map.
     Draw the map from position density; no Riot map art.
   - Start side, and first-objective timing and choice: void grubs, dragon, herald.
   - Lane swaps, and their first-tower and first-blood tendencies.
   - Tied to the champions picked ("on Lee Sin they start top side 70% of the time, n=12").
7. **Self-scout.** The same scout views run on Cloud9 Kia: how readable are we?

**Champion visuals:** champion names with role-colored badges by default. Square champion icons from Riot Data
Dragon may be loaded at runtime from Riot's CDN with Riot's standard legal notice in the footer. Never commit Riot
image files to the repo.

### 2.2 Demo story (the 3-minute video must show this)

Cloud9 Kia prepares a Bo5 against its most frequent 2026 LCS opponent (pick it from `lol/series.csv` and
`meta/games.csv`). Show:
1. The opponent scout answering the judges' two questions with real numbers.
2. Game 1 drafted on the board, with recommendations and the win bar moving.
3. Game 3 with pools visibly shrinking and a Fearless warning.
4. A "how to win" card.
5. The series planner sheet.

## 3. The data (GRID, official)

- Clone **github.com/cloud9esports/stl-hackathon-2026-grid-starter** **next to** this repo, never inside it. A sparse
  checkout of `lol` and `meta` is enough. Read its `README.md` and `AGENTS.md` in full before writing the pipeline.
- **License (proprietary, hackathon use only):** never commit data files or anything derived from them that contains
  the data (decompressed JSONL, CSV or Parquet extracts, DuckDB or SQLite files, caches, copies of `meta/`). Code,
  charts, screenshots and **aggregate results** are fine to commit and to deploy. No redistribution, no commercial use,
  no use after the hackathon. Add the data repo's recommended `.gitignore` block, and run its
  `git ls-files | grep -Ei '\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter'` check before every
  push (it must print nothing).
- **AI tools and the data:** the license requires that "If a tool lets you opt out of training on or retaining your
  inputs, you must turn that on." Do this for every tool you control in this VM (Junie, Air, any LLM endpoint), and
  put the owner's part (their harness and model account settings) in `docs/needs-user.md`.
- **Format facts:** each series is one zstd JSON Lines file of envelopes with `events`. Event types read
  `{actor}-{action}-{target}`, and a `!` reverses an earlier event (undo it when replaying). Picks and bans are
  `team-picked-character` and `team-banned-character`, also in `draftActions`. Full states arrive only at structural
  moments (`includesFullState: true`); merge partial states by ID. IDs are strings. Positions are Summoner's Rift
  units. Watch the caveats: the LCS file `2885343` has two sessions (only session 1 is real), 18 LoL series are
  invalid, and team names change (join on team ID).
- **Coverage:** LCK, LEC, LTA North and South, and LCS, 2025 and 2026 (745 series, 1,741 games). Cloud9 appears as
  **Cloud9 Kia** in the LCS.
- **Scale:** stream every file and never decompress to disk. Process series in parallel into a local, git-ignored
  DuckDB file of compact derived tables (series, games, draft actions, rosters, results, early-game positions for
  jungle paths, objective events). Make the pipeline incremental and resumable.
- **What ships to the web app:** aggregates and model parameters only: per-team and per-player pick, ban and win
  counts by patch window, side and game number; Fearless shift tables; model coefficients or a compact model file;
  binned jungle path summaries; objective timing distributions. To replay a real past draft as a demo, a single
  series' 20 pick and ban actions are a small, aggregate-level record; ship at most the few needed for the demo, and
  list them in `docs/data-policy.md`. No event-level dumps, no positions per event, no copies of the feeds. Write the
  export rules in `docs/data-policy.md` and enforce them with a test that fails if an export breaks them.

## 4. Architecture and stack

- `pipeline/`: Python 3.13+ with `uv` (`zstandard` or Python 3.14 `compression.zstd`, `duckdb`, `numpy`, `pandas` or
  `polars`, `scikit-learn`). Commands: `uv run draftroom ingest`, `uv run draftroom build`, `uv run draftroom train`,
  `uv run draftroom export`. Reads the data from `STL_DATA_DIR` (default `../stl-hackathon-2026-grid-starter`).
- `web/`: a static single-page app (Vite plus TypeScript strict plus React or Svelte; your choice, documented). The
  win model runs in the browser from exported parameters. The Fearless rules engine is a pure TypeScript module with
  exhaustive unit tests. Plans are stored in browser storage plus JSON export and import. Print stylesheet.
- No server, no database, no keys on the demo path, so it deploys as a static site and cannot break during judging.
- Tests: pytest for the pipeline (event replay including `!` reversals, draft extraction, model evaluation, export
  policy), Vitest for the rules engine and recommendation logic, Playwright end-to-end tests for the demo story.

## 5. JetBrains tooling (judged: "how thoroughly and skillfully does the project use JetBrains tools?")

Use JetBrains tools for real work and leave evidence a judge can check. The owner has a JetBrains **All Products
Pack** (every JetBrains IDE) and **JetBrains AI Ultimate** (AI credits for Junie and Air). Record what worked and what
did not in `docs/build-log.md`.

**Who does the work.** The owner runs this brief in **Qwen Code** (the conductor harness on the VM). Qwen Code sets
up the VM, installs Junie and the other JetBrains tools, and drives **Junie headless** (item 1) so that **Junie writes
the application code** (the pipeline, the win model, the web app and the tests). Qwen Code plans the work, writes Junie's task prompts, reviews every diff,
runs the checks, and writes the docs and the video. Qwen Code may make small fixes itself (a typo, a config line,
a failing import), but features and real logic go to Junie, so the JetBrains work is real and visible in the logs.
Junie's model follows the model rule below (Gemini 4 Neon through JetBrains AI, or Fireworks Nexus when the owner says
so or the credits run out). Qwen Code's own model is separate from Junie's and never uses the JetBrains credits.

1. **Junie, the main builder:**
   - **Install:** `curl -fsSL https://junie.jetbrains.com/install.sh | bash`.
   - **Authenticate:** `JUNIE_API_KEY` from `.env`, the owner's personal token tied to the JetBrains AI
     subscription.
   - **Run headless from the repo root:** `junie --trust-project --skip-update-check --model <model>
     --output-format json --log-prompt-usage "<task>"`. Add `--session-id ... --resume` to continue a session.
     `junie --help` and junie.jetbrains.com/docs/parameters.html list every flag.
   - **Model rule, strict:** the JetBrains credits must **never be spent on Claude or any other Anthropic model**.
     - **Model source, in this order:**
       1. **If the owner's prompt names a model source, follow it.** "Neon" means `--model gemini-4-neon` through
          JetBrains AI; "Nexus" means `--model custom:nexus` (see item 5).
       2. Otherwise, use **`gemini-4-neon`** (Gemini 4 Neon) through JetBrains AI while AI credits are available.
       3. When the credits run out, or the owner says so, switch to **`custom:nexus`** (Fireworks Nexus Auto) for
          everything.
     - Always pin the model with `--model` (or `JUNIE_MODEL`). Never run on the default or on a `mix.*` preset
       (`mix.lite`, `mix.normal`, `mix.hard`, `mix.frontier`): JetBrains curates and changes those, and they may use
       Claude.
     - **Forbidden:** `sonnet`, `opus`, `fable` and any other Anthropic model.
     - Run `junie list-models` at stage 0, confirm `gemini-4-neon` is listed, and record the output in
       `docs/build-log.md`. The aliases in Junie's online docs are out of date; trust `list-models`.
     - Junie's internal helper model comes from the same provider as the primary model, so pinning Gemini keeps the
       helpers off Claude.
     - Leave the reasoning effort at its default (`medium`) unless a task clearly needs more (`high` or `xhigh`).
     - Write the model id in every log entry, and check the usage logs to confirm that no Anthropic model was used.
   - **Guidelines:** write Junie's guidelines in `AGENTS.md` at the root (Junie reads it), with domain rules in
     `.junie/rules/` (for example the Fearless rules and the data policy), and commit `.junie/` without secrets.
   - **Tasks:** give Junie real, well-scoped features with acceptance tests, for example the Fearless rules engine,
     draft extraction from the feed, the win model training and calibration, the recommendation scorer, or the series
     planner tree. Run Junie's code review agent on each milestone diff and act on what it finds.
   - **Log:** record every run in `docs/junie-log.md`: date, task, model, session id, files changed, tests, outcome,
     tokens and cost.
2. **JetBrains Air CLI** (routes Junie through the owner's JetBrains account and shows quota and request logs):
   - Install it with `curl -fsSL https://download.jetbrains.com/air-cli/stable/install.sh | bash`, then run
     `air login`.
   - The login needs a browser approval by the owner. If it prints a URL or a code, put it at the top of
     `docs/needs-user.md`, mention it in your reply, and keep working with plain Junie and `JUNIE_API_KEY` meanwhile.
   - Once logged in:
     - Run `air agents add junie` so Junie's requests go through Air.
     - After each milestone, run `air limit` (credits left) and save `air gateway log` metadata to
       `docs/air-usage.md`.
     - Optionally add Google Antigravity (`air agents add agy`, Gemini) for a second opinion on hard problems.
   - **Never connect Claude through Air** (`air agents add claude` is forbidden).
   - Docs: jetbrains.com/help/air/cli-about.html.
3. **JetBrains IDEs on the VM (stage 0, before product code):**
   - Install **PyCharm** (for `pipeline/`) and **WebStorm** (for `web/`) from download.jetbrains.com. The All
     Products Pack licenses them. Activation needs the owner's JetBrains account: if it needs a browser, add it to
     `docs/needs-user.md` and use PyCharm's free tier meanwhile.
   - Run each IDE's command-line inspections (`inspect.sh` or the current equivalent) and formatter (`format.sh`)
     headless. Fix the findings, and commit the inspection profiles and the shareable `.idea/` files (not workspace
     or user files).
   - Try to start an IDE headless (the remote development backend, or the IDE under Xvfb) with its **built-in MCP
     server** enabled, and connect Junie and yourself to it as MCP clients. If it works, use the IDE's tools (run
     configurations, inspections, refactorings, search) for real tasks and log each use.
   - If an IDE runs under Xvfb, record short clips (window only) of the IDE showing Draft Room's code, inspections,
     run configurations and Junie at work, for the video and the bonus write-up (`demo/footage/ide-*.mp4`).
   - **DataGrip** on the git-ignored DuckDB file is a plus if the GUI works under Xvfb: a clip of the derived tables
     and a committed data source definition without any data.
   - Report the outcome of each stage 0 step in your first reply.
4. **Qodana in GitHub Actions** (JetBrains' inspection engine in CI): a workflow with a free linter that needs no
   token (for example the Python community linter for `pipeline/`; check JetBrains' docs for which linters are free).
   Keep the report clean and commit `qodana.yaml`.
5. **Credits, and Fireworks Nexus as the fallback model source:**
   - AI Ultimate is generous but finite, and the owner will not buy more. Check `air limit` or Junie's usage after
     every milestone, and record it in `docs/air-usage.md`.
   - **Nexus profile.** If `FIREWORKS_API_KEY` is in `.env`, create a Junie custom model profile at stage 0 so the
     fallback is ready: `.junie/models/nexus.json`. Commit it; the key stays an environment reference, never a
     literal: `{"id": "auto", "displayName": "Fireworks Nexus Auto", "providerName": "Fireworks", "baseUrl":
     "https://api.fireworks.ai/inference/v1/chat/completions", "apiType": "OpenAICompletion", "apiKey":
     "${FIREWORKS_API_KEY}"}`.
     - Select it with `--model custom:nexus`.
     - Test it once with a tiny task.
     - Docs: junie.jetbrains.com/docs/custom-llm-models.html and docs.fireworks.ai/nexus/apis-and-sdks.md.
     - Nexus Auto picks a Fireworks open model per turn. Never add Anthropic or OpenAI provider keys to it.
     - Nexus keeps zero data retention, which satisfies the GRID license.
   - **Running on Nexus:** start Junie **without** `JUNIE_API_KEY` in its environment
     (`env -u JUNIE_API_KEY junie --model custom:nexus ...`). That way no JetBrains credits are used and no JetBrains
     built-in model handles helper tasks.
   - **Switch to Nexus** only when:
     - the owner's prompt says so, or
     - the JetBrains credits are exhausted, or Junie returns quota errors.

     Write the switch, its date and the reason in `docs/build-log.md` and `docs/needs-user.md`.
   - **Quality on Nexus:** if Nexus Auto output is weaker on a task (failed tool calls, loops, wrong edits), break the
     task into smaller steps with tighter acceptance tests, and review its diffs more strictly.
   - **When Nexus pauses:** Nexus Pro has a usage cap that pauses until its window resets. If that happens, wait for
     the reset (or until the owner says the credits are back), and note it in the build log. Never buy anything.
6. **Data license:** turn off every option in JetBrains tools that shares or retains inputs for training (the GRID
   license requires it).
7. **The record:** `docs/jetbrains.md` lists every JetBrains tool used, what it did, and links to the evidence:
   - commits written by Junie, `.junie/` and `docs/junie-log.md`
   - Air usage logs
   - `.idea/` and inspection reports
   - Qodana runs
   - IDE MCP calls and IDE footage

   This feeds the README, the Devpost "which JetBrains tools and what each did" answer, and the bonus prize
   write-up. Every claim must be true and match the logs.

## 6. The VM: needs and limits

- **Needs:**
  - Linux with at least 16 GB of RAM and 40 GB of free disk, with long-running jobs allowed.
  - Network access to:
    - **Code and packages:** github.com, raw.githubusercontent.com, registry.npmjs.org, pypi.org,
      files.pythonhosted.org
    - **JetBrains:** download.jetbrains.com, download-cdn.jetbrains.com, plugins.jetbrains.com,
      junie.jetbrains.com, account.jetbrains.com, and the JetBrains AI endpoints Junie and Air call (*.jetbrains.com,
      *.jetbrains.ai)
    - **Champion data:** ddragon.leagueoflegends.com (Riot Data Dragon static data)
    - **Second model source:** api.fireworks.ai (Fireworks Nexus, for Junie's custom model profile)
    - **Narration:** api.elevenlabs.io

  The harness's own model provider (for example Fireworks Nexus) is the owner's choice and outside this brief.

  If something essential is blocked, say so in your first reply and continue with what works.
- **You cannot deploy.** The owner's local session deploys `web/` to Vercel from `docs/deploy.md` (exact build
  command, output directory, no environment variables needed) and sends you the URL. Then update the README, docs and
  video plan with it.
- **Keys** in the paste file go in `.env` (git-ignored) and nowhere else: never committed, printed, put in a URL, a
  log, a screenshot or a video frame.

## 7. Engineering rules

- Git identity: `chinesepowered <22500229+chinesepowered@users.noreply.github.com>` for every commit, including any
  commits Junie makes (set it in the repo config). No Co-Authored-By lines. Work on `main`; commit and push after
  every working milestone. Do not leave extra branches on the remote.
- Build, type check, lint and tests pass before every push. TypeScript strict, no type casts.
- No em dashes anywhere: UI copy, docs, README, Devpost text, commit messages.
- Before every push, scan the whole history for keys and for data files (section 3).
- Never use Vercel Blob, Vercel KV or any hosted storage: the owner's Blob quota is used up. Everything ships as static
  files in the build output, and per-user state lives in the browser.
- Keep `docs/build-log.md` (decisions, problems, what was verified) and `docs/needs-user.md` (only things that need
  the owner), newest first.
- No analytics, no third-party scripts, no external fonts at runtime (bundle them). The app must work offline once
  loaded, so it also works in a practice room or at a venue; Data Dragon icons may fall back to text badges offline.
- Accessibility: blue and red sides readable by color-blind viewers (add shapes or labels, not color alone), keyboard
  navigation, readable at 1920x1080 and on a laptop.
- License: AGPL-3.0 (already in the repo). Add a short trademark note in the README: "Draft Room" name and logo are
  reserved by the author. Credit third-party libraries and Data Dragon in `docs/CREDITS.md`. Add the Riot and GRID
  attribution from the data repo's license section ("Match data is provided by GRID. This project is not endorsed by
  Riot Games.").

## 8. Deliverables

1. The pipeline, the model, the web app, and tests (unit plus a Playwright run of the demo story).
2. `README.md` written for the judges. The owner's rule for every README: "make the readme.md for the judges. 3-4
   sentence description of our project. the problem we're solving and our solution. summary table of sponsors used.
   detailed section for each sponsor. maybe an architecture diagram somewhere too. it should pitch our project well to
   judges reading." Here the "sponsors" are JetBrains (each tool separately: Junie, Air CLI, the IDEs and their MCP
   server, Qodana), GRID data, and Cloud9's coaching workflow. Use a table, a section per item, and a Mermaid
   architecture diagram. The live URL and the video link go on their own line near the top. **No caveats** in the
   README or Devpost text; caveats belong in `docs/build-log.md`. Keep every claim true and lead with the strongest
   measured results.
3. `docs/methodology.md`: the host requires a methodology write-up. Cover the approach, the Fearless rules (and how
   the data confirmed the variant), the tendency statistics and sample-size rules, the recommendation scoring, the win
   model with its features and held-out evaluation, the macro context extraction, and data coverage.
4. `docs/devpost.md`, ready to paste: project name, tagline (200 characters at most), the description in the
   README's order, the "which JetBrains tools and what each did" answer, the methodology summary, "built with" tags,
   and testing instructions for judges.
5. `AI_SHOWCASE.md`, the bonus prize entry: how AI and JetBrains tools built this project. Cover Qwen Code as the
   conductor and Junie as the main builder on a VM, driven headless and routed through Air CLI, plus the IDE's MCP tools and Qodana. Say what each
   one solved, give real numbers from the logs (tasks, commits, tests, credits), and say what a human decided.
   Honest and specific.
6. `docs/screenshots/`: 5 or 6 PNGs at 1920x1080 of the deployed site (opponent scout, draft board mid-draft, Fearless
   lockouts in game 3, how-to-win card, series planner, macro panel).
7. **The demo video, 3:00 at most** (aim for 2:45):
   - **Script:** `demo/script.md` with a shot list and narration following section 2.2. Open with the problem in one
     sentence, end with impact for Cloud9.
   - **Footage:** record with Playwright against the deployed site at 1920x1080, a live run with waits cut. Record
     only the app page (browser page video), never a desktop capture. Add an IDE or Junie clip of 5 to 10 seconds if
     available.
   - **Narration:** ElevenLabs, voice **Jessica `cgSgspJ2msm6clMCkdW9`, a young female narrator**. Always this
     young female voice; never a male voice. Use the key in `.env`.
   - **Captions:** burned in. Every caption must have the matching narration audible at that moment. Transcribe the
     final render and check each caption window before calling it done.
   - **Output:** `demo/video.mp4` (H.264, AAC), plus `demo/thumbnail.png` at 1280x720.
   - Rendered media is git-ignored: keep the scripts and the lines in git, and put the mp4 in a GitHub release.
8. A short vertical video (9:16, 45 to 60 s, same narrator) for the bonus prize showing the AI workflow (Junie runs,
   IDE tools, the pipeline). `demo/ai-workflow.mp4`.
9. `docs/CREDITS.md`, `docs/data-policy.md`, `docs/jetbrains.md`, `docs/deploy.md`, `LICENSE`.

## 9. Order of work and the quality bar

The goal is to **win Category 2**, not just submit. Quality beats speed. The only date is the hard deadline:
Tue Jan 12 2027, 11:00 AM PT.

Stages, in order:
1. Stage 0: VM, Junie, Air, IDEs and data access.
2. The pipeline and draft extraction.
3. The Fearless rules engine and draft board.
4. The opponent scout.
5. The win model with its evaluation.
6. Recommendations and how-to-win cards.
7. The series planner and macro context.
8. Polish.
9. The owner deploys.
10. Docs, screenshots, AI showcase and videos.

Before calling the work done, review it as the judges would, and improve until each answer is a clear yes:
- **Head coach:** would Cloud9's head coach trust these recommendations and use this tool in prep?
- **Judges' questions:** does it answer both of the judges' questions with real numbers?
- **Win bar:** is the win bar calibrated and stable?
- **JetBrains:** is the JetBrains work real and visible?
- **Video:** does the video tell the story in under 3 minutes?

Write the review in `docs/self-review.md`, scored against the five judging criteria. Fix the weakest criterion first.
