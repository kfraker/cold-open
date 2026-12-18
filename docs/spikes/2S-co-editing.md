# Spike 2.S: writing together

**Question:** which document model should the editor be built on, so two writers (or one writer on two devices) can edit the same script, live or offline, and always end up with the same script? And can the live connection run on the free plans already in use?

**Answer:** ProseMirror's own collaboration (`prosemirror-collab`), not Yjs. Yjs has an open bug that makes copies disagree for good, and it credits text to the wrong writer. ProseMirror's model kept every copy identical in every run, in all three browser engines. It loses more than Yjs in one case: when one writer deletes a line the other was editing offline. The recommendation is **change**, not a plain go: the roadmap's "nothing is lost" can't be met by either model as written, so it needs rewording (below). How the live connection runs is an open item for the owner.

The spike code is on the `spike/collab` branch and is never merged. It's throwaway: the real editor (Epic 2) and writing-together stories (Epic 4) are written fresh, with tests, from what was learned here.

## What was built
- **The editor from spike 0.S,** with bold, italic and underline added, on the same 157-page sample script (2,725 elements), with page breaks from the 0.S layout engine.
- **Both models, behind one switch:**
  - **ProseMirror collaboration:** the server keeps one ordered list of changes. A browser sends its changes with the version it started from; if the other writer got in first, the server refuses, and the browser takes the other writer's changes, re-bases its own on top and sends again. Undo is ProseMirror's history, which skips the other writer's changes.
  - **Yjs,** through TipTap's free Collaboration extension (`@tiptap/extension-collaboration` 3.33.1, `@tiptap/y-tiptap` 3.3.1, `yjs` 13.6.33, the latest stable release). Each copy can merge with any other in any order, so the server only stores and forwards. Undo is Yjs's own undo manager.
  - All MIT-licensed.
- **A small relay server** that stores and forwards changes, modelling what a serverless function in front of a database could do. It can deliver changes by **polling** (each browser asks every half second or second) or by a **held-open stream** (Server-Sent Events), and can add a network delay.
- **Playwright tests with two writers,** each in their own browser profile, on one 150-page script, driven by seeded random edits: typing, deleting, splitting and joining elements, changing element types, styling, and undo.

## Results
Machine: Intel Core i9-13900K desktop, 64 GB (as in 0.S). Chromium unless stated. Raw numbers are in `spike/results/` on the branch.

| Check | ProseMirror | Yjs |
|---|---|---|
| Copies identical after 600 random edits at once, 3 runs (Chromium, Firefox, WebKit) | **Yes, every run** | **No:** 5 of 13 runs ended with copies that disagree for good (Firefox 2 of 3, WebKit 2 of 3, Chromium 1 of 7) |
| Copies identical after both write offline (1,500 edits each, about 30 minutes' writing run at test speed, half in the same 4 elements) | **Yes**, all three engines | **No** with undo (2 of 3 seeds in Chromium; Firefox and WebKit too). **Yes** with undo left out (3 of 3) |
| A change shows for the other writer (no network delay) | 95th percentile **19 ms** | **23 ms** |
| Typing while the other writer makes about 10 changes a second (95th percentile, target 50 ms) | Chromium **19–20 ms**, Firefox **8 ms**, WebKit **29–32 ms** | Chromium **20–21 ms**, Firefox **8–9 ms**, WebKit **28–31 ms** |
| Page breaks match the layout engine once changes settle | Yes | Yes |
| Page breaks right straight after each incoming change | Chromium: wrong for a moment after 73 of 200 changes, until the next recalculation (Firefox and WebKit 0) | Always (0 of 200) |
| Undo removes only my own words (co-writer typing elsewhere in the same 40 elements) | 28–29 of 30 co-writer words kept (see below) | 30 of 30 |
| Undo, co-writer typing *inside* my fresh words | 6 of 20 kept | 20 of 20 |
| Each word credited to the writer who typed it | **0 wrong** of 529 | **35 wrong** of 82 after splits and joins |
| Data sent and received for an hour of heavy typing by both | about 20–25 MB | about 4–5 MB |

### Why Yjs disagrees
Both copies held exactly the same pieces of text but put one piece in a different place. Yjs had created that piece, when undoing, with an impossible position: it said it sat both just after and just before the same neighbour. This is a known, open Yjs bug in how undo restores deleted text ([yjs#823](https://github.com/yjs/yjs/issues/823), with [#811](https://github.com/yjs/yjs/issues/811) and [#864](https://github.com/yjs/yjs/issues/864); fixes proposed in [PR #810](https://github.com/yjs/yjs/pull/810) and [PR #795](https://github.com/yjs/yjs/pull/795), not released). Turning off garbage collection and sending changes one by one made no difference. Without undo, Yjs merged correctly every time. An editor can't ship without undo, and "both copies always end up identical" is a hard target ([nfr.md](../nfr.md)).

### Why Yjs credits the wrong writer
When a writer presses Enter in the middle of a line, or joins two lines, TipTap's Yjs binding deletes the moved text and types it again as that writer. The moved words are then credited to whoever split or joined. Compare (7.3) needs to show who wrote what, so this would be wrong in most real scripts. ProseMirror's changes keep the original text in place, so every word stays with its writer.

### Offline merging: what gets lost
Writer A worked offline in 10 elements, only adding: typing, styling, changing element types and splitting lines. Writer B, also offline, in the same 10 elements, first removed something, then typed. Out of A's 153 words:

| What B removed | Lost with ProseMirror | Lost with Yjs |
|---|---|---|
| 60 pieces of text | 19 | 13 |
| 6 joins of two lines | 12 | 18 |
| 6 whole elements | **142** | 18 |

B never lost a word. Neither model can keep words typed into text the other writer deleted: the deletion and the typing contradict each other. ProseMirror loses much more when a whole element is deleted, because its deletion grows to cover everything typed into that element, including lines split off it. ProseMirror does report exactly which changes it dropped, so the app can tell the writer and offer them back.

### ProseMirror's undo and the co-writer's words
Undo removes the words I typed. If my co-writer typed inside those words (for example, fixing a word in a sentence I just wrote), undoing my sentence removes their fix with it. Yjs keeps the fix, stranded where the sentence was. Both are defensible. It's rare in practice: in the "nearby" run it hit 1 or 2 of 30 words.

## The live connection on the free plans
Vercel's Hobby plan includes 1,000,000 function calls, 4 CPU-hours and 360 GB-hours of memory a month. Each function has a fixed 2 GB, charged for as long as a request is open, including a held-open stream or WebSocket, and no request stays open more than 5 minutes ([Vercel limits](https://vercel.com/docs/functions/limitations), [pricing](https://vercel.com/docs/functions/usage-and-pricing), [WebSockets](https://vercel.com/docs/functions/websockets)). Neon Free includes 100 compute-hours a month per project, and the database sleeps after 5 minutes without queries ([Neon Free](https://neon.com/faqs/free-plan-limits-and-quotas)). Live notifications from Neon (`LISTEN`) need a direct connection, not the pooled one ([Neon pooling](https://neon.com/docs/connect/connection-pooling)).

Measured with a 100 ms network round trip added, both writers typing in bursts at about 60 words a minute, changes sent at most every 250 ms:

| How changes arrive | 95th percentile delay (ProseMirror / Yjs) | Requests per hour of heavy typing by both (ProseMirror / Yjs) | Fits the free plans for about |
|---|---|---|---|
| Held-open stream | **0.37 s / 0.37 s** | 35,000 / 14,000 (sends only) | 28 / 72 hours a month by function calls; up to 90 hours by memory if the two streams run on separate instances |
| Polling every 0.5 s | **0.65 s / 0.84 s** | 74,000 / 46,000 | 13 / 22 hours |
| Polling every 1 s | 1.1 s / 1.35 s (misses the 1 s target) | 60,000 / 31,000 | 17 / 32 hours |

These are worst-case hours: both writers typing almost non-stop. Real sessions have reading and thinking, and the prototype's sending can be tuned (ProseMirror's loop sends after every confirmation; it could wait for the next batch). Neon is not the limit: the database is awake while anyone writes anyway (100 compute-hours is about 400 hours awake at the smallest size). ProseMirror's stored change list grows about 3 MB per hour of heavy typing, so the server must regularly fold old changes into a saved copy, keeping only who wrote what.

On Vercel, a held-open stream can only hear about the other writer's change if it checks the database, a few times a second (cheap in CPU), or holds a direct `LISTEN` connection. The delay above doesn't include that check, so expect about 0.25 s more. None of this was measured on Vercel itself: only `main` and `dev` deploy, and the spike stays off both. Story 4.2 measures it on the `dev` preview before the connection is final.

## Not covered by the spike (carried into the real stories)
- **Real network and Vercel timings** (4.2), as above.
- **Held-open streams count against the browser's connection limit.** In WebKit, the writers twice stopped catching up after several tests. The cause was the test harness: it left earlier tests' pages open, their streams used up the browser's six connections to the server, and new requests waited for ever. Closing each test's pages fixed it. The real app must keep to one stream per open script, close it when the script closes, and put a time limit on every request (2.6, 4.2). Vercel serves HTTP/2, which shares one connection, so this matters most locally.
- **Page breaks after re-basing** (Chromium): recalculate them straight after an incoming change that re-based local work, not 150 ms later (3.2).
- **Compacting the change list** and keeping authorship when it's folded (2.6, 7.3).
- **Live cursors and "who's here"** (4.3): not tested.

## Recommendation
**Change:** build on ProseMirror's own collaboration, with these changes to the plan:
1. **Reword "nothing lost"** (nfr.md, R5 and 2.7). Proposed: "Offline work on both sides merges with nothing lost *silently*: anything the merge has to drop, because the other writer deleted the text it was in, is shown to the writer, who can restore it from the snapshot taken before the merge." The snapshot is already in 2.7; telling the writer is new.
2. **Undo** (2.8): undo removes my own changes, including anything typed inside them. Accept this, and say so in the help.
3. **The live connection:** the owner chooses (open item):
   - **a. Held-open stream on Vercel, only while both writers have the script open** (recommended). About 0.4–0.6 s; fits the free plans for roughly 28–90 hours a month of both writers typing hard, more in real use. More moving parts: the stream reconnects every 5 minutes and checks the database for the other writer's changes.
   - **b. Polling every half second, only while both writers have the script open.** About 0.7–0.9 s, close to the 1 s target once real network time is added. Simplest. Roughly 13–22 hours of heavy co-writing a month.
   - **c. A new free real-time service.** Not needed unless the two of you write at the same time for more hours a month than the above.
4. Risks: R5 stays open until 2.7's merge tests pass; R10 depends on the connection chosen; R11 (co-editing slows typing) can be downgraded to monitored, since typing stayed at 8–32 ms with changes arriving.

## Decision
**Change, as recommended** (owner, 2026-12-18):
- **Model:** ProseMirror's own collaboration (`prosemirror-collab`). Yjs is not used.
- **Merging:** "nothing lost" becomes "nothing lost silently" in [nfr.md](../nfr.md), risk R5 and stories 2.7 and 4.5.
- **Undo:** removes my own changes, including anything typed inside them (2.8).
- **Live connection:** option a, a held-open stream from a Vercel Function, open only while both writers have the script open. The owner and their partner expect to write at the same time for **about 10 hours a month**, well inside the measured fit.

Recorded in the [decision log](../decisions.md), [nfr.md](../nfr.md), [risks.md](../risks.md), [services.md](../services.md), [architecture.md](../architecture.md) and the [roadmap](../requirements/roadmap.md). Spike code: [`spike/collab` branch](https://github.com/kfraker/cold-open/tree/spike/collab/spike).
