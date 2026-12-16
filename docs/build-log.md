# Build log (newest first)

## 2026-12-16, stage 0 (in progress)

- VM: Ubuntu 24.04, 4 vCPU, 16 GB RAM, 57 GB free disk. Node v24.22.3, git 2.56.1, gh 2.106.1
  (logged in as chinesepowered2). System Python was 3.12.3; installed CPython 3.13.16 via uv 0.13.4.
- Repo checkout: `/workspace/hack-c9-draftroom` (this VM's workspace root is `/workspace`, so `~/c9` is a
  symlink to it; the GRID data repo sits next to the repo at `/workspace/stl-hackathon-2026-grid-starter`).
- Keys written to `.env` (mode 600), `git check-ignore .env` passes. Keys are never printed or committed.
- Junie CLI 26.12.2 (4327.4) installed to `~/.local/bin`. `junie list-models` with the owner key lists
  **gemini-4-neon** (Gemini 4 Neon, efforts low..xhigh, default medium). Full output saved at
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