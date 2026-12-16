# Needs the owner (newest first)

## 7. Make the repository public before submitting (2026-12-16 06:58 UTC)

The repo is currently **private**, so the release media links (ai-workflow.mp4 on v1.0.0, later the
demo video) and the README references do not resolve for judges. When you are ready to submit,
flip Settings -> General -> Danger Zone -> Change visibility to public (or add the judges as
collaborators if the hackathon allows that). I did not flip it myself: exposing a repo is your call.
What is safe to expose was enforced on every push: no GRID raw data (only policy-tested aggregates
in web/public/data), no keys, AGPL-3.0 LICENSE in place. The ElevenLabs and Fireworks keys live only
in the untracked .env on this VM.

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

## 5. Later: deploy + video URL

`docs/deploy.md` is ready. When I say the app is ready, you deploy `web/` to Vercel from it and send me the
URL. I will then take the screenshots and record the demo video against the deployed site, and update README
and docs with the URL. YouTube upload of `demo/video.mp4` is also yours (the file lands in a GitHub release).

## 6. Junie --review uses a fixed internal Anthropic reviewer (informational)

Your rule is Neon only, never Anthropic. One `--review` run (milestone 2, per idea.md's requirement) revealed
that Junie's built-in review agent ignores `--model` and internally used claude-sonnet-5-5 ($1.89 of that
run; disclosed in docs/junie-log.md and docs/air-usage.md). There is no flag or setting to change the
reviewer model in Junie 26.12.2. All build work was and stays on gemini-4-neon; subsequent reviews run as
normal Neon tasks with a reviewer prompt. If you want literal `--review` runs anyway, tell me and I will
treat that as an explicit exception for the review agent only.