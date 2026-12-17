# Needs the owner (newest first)

## 7. Repository visibility - DECIDED: stays private (owner, 2026-12-17)

The owner instructed "Do not make the repo public", so visibility stays private. Consequence to
keep in mind at submission: release media links and repo links in README/Devpost only resolve for
people with repo access; the YouTube video and the Vercel app are public. If judges need repo
access, add them as collaborators or share the media files directly.

## 0. JetBrains AI credits exhausted (2026-12-16 03:45 UTC) - fallback active, top-up optional

Junie stopped mid-task with "Insufficient account balance. All tokens in your account have been spent."
Cumulative JetBrains AI spend at that point: about $28.5 (itemized in docs/air-usage.md). Per your
standing instruction, all further Junie runs use the **Nexus fallback** (Fireworks, zero retention,
`FIREWORKS_API_KEY`, never Anthropic). Work continues without you. If you want the remaining tasks back
on Gemini 4 Neon (it built everything so far and quality has been excellent), top up the JetBrains AI
balance and say "back to neon"; I will switch immediately and log the change.

## 1. Air CLI login (JetBrains account, browser approval) - optional, work continues without it

Air CLI is installed and waiting. Junie already runs with `JUNIE_API_KEY`, so this only unlocks Air routing,
`air limit` quota checks and `air gateway log` evidence.

The login URL issued at 01:49 UTC **expired unused at 02:14** (login processes live about 25 minutes).
Say the word and I mint a fresh one in seconds; nothing else changes about the options below.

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

## 5. Deploy - DONE (2026-12-17); remaining: YouTube upload of the demo video

Deployed by the owner: https://hack-c9-draftroom.vercel.app (from 1d198ce). The AI workflow video is
on YouTube: https://www.youtube.com/watch?v=r7pGId8bt-E (uploaded by the owner). The product demo
video, screenshots and thumbnail are recorded against the live site and attached to release v1.0.0.
Remaining owner step: upload the demo `video.mp4` to YouTube if you want it there too, and send the
link so I can wire it next to the release link.

## 6. Junie --review uses a fixed internal Anthropic reviewer (informational)

Your rule is Neon only, never Anthropic. One `--review` run (milestone 2, per idea.md's requirement) revealed
that Junie's built-in review agent ignores `--model` and internally used claude-sonnet-5-5 ($1.89 of that
run; disclosed in docs/junie-log.md and docs/air-usage.md). There is no flag or setting to change the
reviewer model in Junie 26.12.2. All build work was and stays on gemini-4-neon; subsequent reviews run as
normal Neon tasks with a reviewer prompt. If you want literal `--review` runs anyway, tell me and I will
treat that as an explicit exception for the review agent only.