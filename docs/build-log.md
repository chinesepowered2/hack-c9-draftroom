# Build log (newest first)

## 2026-12-16 02:10 UTC, milestone 1: pipeline core (Junie T1)

- Junie (gemini-4-neon, effort high) built pipeline/: 745/745 LoL series streamed into DuckDB in 298.5s,
  0 decode errors; 728 valid series, 1,697 valid games, 33,916 draft actions. Incremental re-run: 0.06s.
  Conductor re-ran all 9 tests and the build report; green.
- **Rules verdict: global hard fearless everywhere 2025-2026.** Zero same-team and zero cross-team pick
  reuse in 9,690 late-game picks. LCS 2026: 74 series, 1,370 late picks, zero reuse.
- **2026 First Selection rule found in the data:** LCS 2026 red side drafts first in 141/212 games
  (LEC 2026 mixed: 134 blue / 98 red). Engine contract updated with per-game firstSelection config.
- Demo opponent: **LYON** is Cloud9 Kia's most frequent 2026 LCS opponent (7 series, 22 games;
  C9 total 27 valid series). Longest head-to-heads are 4-game playoff series (2885358, 3000372, 3000378).
  A true Bo5 exists vs FlyQuest (2953533, Split 2 Playoffs, 5 games).
- WebStorm GUI requires license activation (owner step, needs-user item 3); headless inspect.sh and
  format.sh confirmed working without a license. PyCharm runs (free tier) with MCP server enabled;
  footage of Junie in the IDE terminal recorded to demo/footage/ (git-ignored).
- Air login URL captured and handed to the owner in docs/needs-user.md (callback trick documented).

## 2026-12-16, stage 0 (in progress)

- VM: Ubuntu 24.04, 4 vCPU, 16 GB RAM, 57 GB free disk. Node v24.22.3, git 2.56.1, gh 2.106.1
  (logged in as chinesepowered2). System Python was 3.12.3; installed CPython 3.13.16 via uv 0.13.4.
- Repo checkout: `/workspace/hack-c9-draftroom` (this VM's workspace root is `/workspace`, so `~/c9` is a
  symlink to it; the GRID data repo sits next to the repo at `/workspace/stl-hackathon-2026-grid-starter`).
- Keys written to `.env` (mode 600), `git check-ignore .env` passes. Keys are never printed or committed.
- Junie CLI 26.12.2 (4327.4) installed to `~/.local/bin`. `junie list-models` with the owner key lists
  **gemini-4-neon** (Gemini 4 Neon, efforts low to xhigh, default medium). Full output saved at
  `docs/list-models-stage0.json`. Model rule: gemini-4-neon only, never Anthropic, never mix.* presets.
- Every Junie run passes `--share-anonymous-statistics=false` (GRID license: opt out of input retention
  and training wherever the tool allows).
- Nexus fallback profile committed at `.junie/models/nexus.json` with `${FIREWORKS_API_KEY}` reference.
- Git identity: repo config sets `chinesepowered <22500229+chinesepowered@users.noreply.github.com>` per
  idea.md section 7. The VM harness enforces the linked account (`chinesepowered2`) for commits and adds a
  Co-authored-by trailer at the wrapper level; noted in `docs/needs-user.md`.
- Air CLI installed. `air login` needs a browser approval; status tracked in `docs/needs-user.md`.
- PyCharm 2026.3.1, WebStorm 2026.3.1, DataGrip 2026.3.1 downloading to `~/ide/`. Xvfb, ffmpeg, zstd installed.
- GRID data repo cloned (sparse: `lol`, `meta`, plus root docs), 716 MB. README.md and AGENTS.md read in full.
  745 LoL series, 1,741 games; LCS 2026 = Split 1 (21), Split 2 (36), Split 3 (11), Promotion (7).
  Caveats recorded: series 2885343 has two sessions (session 1 real), 18 LoL series invalid, join on team ID.