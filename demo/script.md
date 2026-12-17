# Demo video script (target 2:45, hard cap 3:00)

Narration: ElevenLabs Jessica (young female), burned-in captions verified by transcription.
Recorded against the deployed site at 1920x1080. Timings are narration budgets, not exact cuts.

## Beat 0: Hook (0:00 - 0:15)

Screen: Draft Room board, win bar moving as a pick lands.
VO: "Fearless Draft changed pro League: every champion you pick is gone for the rest of the series.
Draft Room is how Cloud9 coaches prepare for it, built on seventeen hundred licensed pro games from
GRID, with Junie writing the code."

## Beat 1: Scout (0:15 - 0:45)

Screen: Scout view, LYON selected; ban heat, first-pick column, comfort pools.
VO: "First, the scout answers the two questions coaches actually ask: what do they ban, and what do
they pick first? LYON on blue side banned Vi and Cassiopeia in two of their three recent game ones.
Every number carries its sample size, and thin samples are flagged, never hidden."

## Beat 2: Draft with the copilot (0:45 - 1:25)

Screen: Draft G1, two bans applied via click, one via keyboard; recs panel expands evidence; win bar
delta chip.
VO: "On the board, every ban and pick gets a recommendation with its reasoning. Opponent priority is
filtered to the current patch window and shrunk toward their base rate, so one lucky game can't fake
a habit. Denial value counts the whole series: their pool only shrinks. The win bar is a calibrated
model that runs entirely in your browser, and it moves with every action."

## Beat 3: Fearless bites in game 3 (1:25 - 1:50)

Screen: Replay series 3000378, jump to G3; pools visibly smaller; lockout warning on a reused pick.
VO: "By game three of this real C9 versus LYON series, the pools have collapsed. Try to re-pick a
champion from game one and the engine stops you: that is Fearless, enforced action by action."

## Beat 4: How to win (1:50 - 2:15)

Screen: How-to-win card for Azir; copy card click.
VO: "The cards exploit the format itself. LYON pick Azir in thirty-five percent of game ones: eight
of twenty-three. When Azir is locked out in game two their win rate falls to twenty-five percent,
versus sixty-three when their game-one core returns. Disjoint cohorts, Wilson intervals, one click to
copy into the prep doc."

## Beat 5: Plan the series (2:15 - 2:35)

Screen: Planner Bo5, lose branch added, pools projection, print sheet flashes.
VO: "Plan the whole series as a tree: win and lose branches inherit their lockouts, pools project per
path, and the printable sheet goes to the stage. Everything saves locally and exports as JSON."

## Close (2:35 - 2:45)

Screen: IDE clip (5s, Junie running in the PyCharm terminal) then logo card with live URL.
VO: "Built by agents, checked by tests, ready for the coach. Draft Room."

## Production notes

- Capture at 1920x1080, 30fps; keep pointer moves slow; cut on action completion.
- Numbers spoken must match the pixels on screen at that moment (re-verify before recording).
- Captions: burn in, then transcribe the final mp4 and diff against this script.
- IDE clip from demo/footage/ide-junie-terminal.mp4, 5 to 10 seconds, no keys visible.
- ai-workflow.mp4 (vertical, 45-60s): prompt, Junie run, diff review, green suite, push, live board.

## Production result (2026-12-17)

Final cut 2:31 against https://hack-c9-draftroom.vercel.app, all beats above in order. Narration
ElevenLabs Jessica, captions burned and transcription-verified (92.8% word match, diffs are
proper-noun spellings only). video.mp4 + thumbnail.png + screenshots on release v1.0.0. Both videos on YouTube (owner
uploads): demo https://www.youtube.com/watch?v=K3ocMAJHWxg, ai-workflow (54s)
https://www.youtube.com/watch?v=r7pGId8bt-E. Spoken numbers re-verified on screen.