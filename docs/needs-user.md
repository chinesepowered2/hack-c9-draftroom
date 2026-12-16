# Needs the owner (newest first)

## 1. Air CLI login (JetBrains account, browser approval) - optional, work continues without it

Air CLI is installed and waiting. Junie already runs with `JUNIE_API_KEY`, so this only unlocks Air routing,
`air limit` quota checks and `air gateway log` evidence.

Current login URL (valid only while the login process is alive, started 2026-12-16 01:49 UTC, expires in
about 25 minutes or once used):

https://oauth.account.jetbrains.com/oauth2/auth?client_id=central-cli&code_challenge=NWMyP14pRZVM0NaBkJF0iosMAyyHszIUfGNL8S-vLqI&code_challenge_method=S256&redirect_uri=http%3A%2F%2F127.0.0.1%3A19515%2Fcallback&response_type=code&scope=openid+ai-access+jcp-user-management+offline_access+jba%3Ar_profile+jba%3Ar_ide_auth+jba%3Ar_assets+org-service&state=Q7Xn6a9Ojun11oKrn7hvlg

The callback goes to `127.0.0.1:19515` **on this VM**, so a normal click in your own browser ends at a
"connection refused" page. Three ways to complete it, pick one and tell me in chat:

- **A (easiest):** say "air login now". I start a fresh login and give you the new URL. You open it, sign in,
  and when your browser lands on the dead `http://127.0.0.1:19515/callback?code=...` page, copy that full
  address-bar URL and paste it to me. I replay it against the VM's localhost to finish the login.
- **B (desktop):** I ask you to use this machine's desktop for one step; you run `air login` in a terminal
  there and sign in with the desktop browser. The callback then hits the right localhost by itself.
- **C (local export):** on your own computer run `air login` (your browser works there), then
  `air login export`, and send me the exported session token privately. I run `air login import` here.

The optional analytics checkbox stays **unchecked** (GRID license requires opting out).

## 2. AI data-sharing opt-outs on your side (GRID license)

The license requires opting out of training and retention wherever a tool allows it. Done on this VM: every
Junie run passes `--share-anonymous-statistics=false`, Air's analytics checkbox is off, Nexus keeps zero
retention. Your part, in your JetBrains account:

- account.jetbrains.com -> Settings -> AI / Junie: turn off anything that shares prompts or code for product
  improvement or model training (wording may vary, e.g. "Detailed data sharing").
- If your JetBrains AI plan has a "training" toggle in the AI Assistant settings of your IDEs, turn it off.

## 3. JetBrains IDE activation (PyCharm / WebStorm / DataGrip on the VM)

Installed at `~/ide/` (2026.3.1). Measured status:
- **PyCharm** runs under Xvfb without activation (free tier) and its built-in **MCP server works** (I use its
  inspections, run configurations and refactorings through MCP).
- **WebStorm GUI refuses to open a project without a license** ("Activate your license to continue"). Its
  headless `inspect.sh` and `format.sh` DO work unlicensed, so web inspections run through those meanwhile.
- Signing in to your All Products Pack needs your JetBrains account in a browser. Same three options as the
  Air login above; if you pick the desktop route we can activate all three IDEs in one sitting. The
  "Free non-commercial use" option asks for usage-statistics sharing, so I did not accept it (GRID opt-out).

## 4. Git identity (informational)

idea.md section 7 asks for commits as `chinesepowered <22500229+chinesepowered@users.noreply.github.com>`.
The repo config is set to exactly that, but this VM's git wrapper enforces the linked account
`chinesepowered2 <361354645+chinesepowered2@users.noreply.github.com>` and appends a Co-authored-by trailer for
the harness bot on every commit. I do not bypass platform controls. If you want author metadata rewritten to
`chinesepowered` before submission, say so and do the rewrite on your machine (or relax the harness identity
setting) and I will verify the result.

## 5. Later: deploy + video URL

When the app is ready I will write `docs/deploy.md`; you deploy `web/` to Vercel from it and send me the URL.
I will then take the screenshots and record the demo video against the deployed site, and update README and
docs with the URL. YouTube upload of `demo/video.mp4` is also yours (the file lands in a GitHub release).