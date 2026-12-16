# Deploying Draft Room

Draft Room is a fully static SPA. No server, no database, no environment variables, no runtime keys.
The build output is `web/dist/`; everything it needs (including the aggregate data) is inside it.

## Owner steps (Vercel)

1. Import the GitHub repo `chinesepowered2/hack-c9-draftroom` into Vercel (New Project).
2. Set **Root Directory** to `web`.
3. Framework preset: **Vite**. Build command `pnpm build` (or `npm run build`), output directory `dist`.
   Install command: `pnpm install` (the lockfile is `web/pnpm-lock.yaml`).
4. No environment variables. Do not add analytics. Deploy.
5. Send the live URL back; it goes into README.md, the Devpost form and the demo video description.

Every later push to `main` redeploys automatically. Data refreshes are part of the repo (the committed
aggregates in `web/public/data/`), so a deploy never needs pipeline access or GRID credentials.

## What must never be deployed

- Anything from `pipeline/.data/` (DuckDB, Data Dragon cache) or the GRID data repo: the license allows
  publishing aggregates only, and the export policy tests enforce what may ship in `web/public/data/`.
- `.env` or any key. The web app has no runtime secrets by design.

## Offline behavior

Once loaded, the app works offline (localStorage state, JSON export/import). Champion icons come from
Riot's Data Dragon CDN and fall back to text badges when unavailable; nothing else leaves the browser.