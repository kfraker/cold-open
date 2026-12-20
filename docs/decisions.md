# Decision log

Key decisions behind Cold Open and why they were made. Newest first. The decisions from initial planning (2026-11-03) were made before any code was written.

## Enter and Tab: the common rules, stored in each script type, and Escape to leave (2026-12-19)
**Decision:** each text element in a script type has `keys` (story 2.3): `enter`, the element a new line gets after Enter at the end of a line; `emptyEnter`, what Enter changes an empty line to; `tab` and `shiftTab`, what they change an empty line to; and `tabAtEnd`, a new line Tab can start at the end of one. Enter in the middle of a line splits it and both halves keep their element. The owner chose (2026-12-19) the rules most screenwriting apps share: Enter after a scene heading gives action, after a character or parenthetical dialogue, after dialogue action, after a transition a scene heading; Tab on an empty line cycles action → character → transition and dialogue ↔ parenthetical, with Shift+Tab going back, and Tab at the end of a speech starts a parenthetical; Enter on an empty line goes back to the flow (dialogue → action, action → scene heading), so pressing it twice ends a speech. Backspace at the start of an empty line removes it. Tab never leaves the script on its own: Escape, then Tab or Shift+Tab, does (owner's choice), and the script's description tells screen readers so. The format refuses a rule that leads to an unknown element or one without text, and an empty-line rule that keeps the element as it is; `emptyEnter` is optional, for a type with one text element.
**Why:** writers moving from Final Draft and similar apps expect these keys, and storing them in the type keeps custom types (5.5) on the same footing. Tab changing elements would otherwise trap keyboard users in the script (WCAG 2.1.2); Escape then Tab is the pattern code editors use, and costs writers nothing. The tests are generated from the definition, one per rule, so a changed rule is tested without a new test.
**Also:** F09's phone half waits for the phone toolbar (2.9), as phones have no Tab key. The typing benchmark now types into the real editor (`ScriptEditor`, with a new optional `content`): on the owner's desktop the 95th percentile stays 18 ms at full speed, and is 158 ms with the CPU 4× slower against 123 ms for the old test editor there (risk R1).
**Alternatives:** Enter after dialogue giving a new character; Tab only on empty lines; a separate key (such as F6) to leave the script; Enter on an empty line doing what Tab does; rules in code rather than in the type.

## The editor's first version: elements as data, a project menu, and "Not saved yet" (2026-12-19)
**Decision:** story 2.2 builds the editor on the project's page, with the owner's choices (2026-12-19): the top bar says "Not saved yet" until saving arrives in 2.6; Rename and Delete (owner only) are in a ⋯ project menu beside the script's title, like each card's More menu; the top bar shows the current element as a plain label ("Element: Dialogue") where 2.4's picker will go; and the navigator is left out until it has something to list. The details panel shows the element and the project. In the document, every paragraph is one `element` node whose `type` attribute is the element's id in the script type, plus a `pageBreak` node, with bold, italic and underline the only marks. Text pasted from another app joins the element the cursor is in, and the lines after it become action, or dialogue when the cursor is in dialogue; elements copied within the editor keep what they are, checked against the type.
**Why:** saying "Not saved yet" is honest and costs nothing that 2.6 throws away, and only the owner uses the sandbox. A menu keeps the top bar clear and matches the project list. One node for every element keeps the same document shape for every script type, including writers' own, and changing an element is one attribute change, which merges cleanly (spike 2.S). The schema is the paste allow-list (threat T3): nothing outside it can be read from pasted HTML. Joining the current element is how pasting works in word processors, and keeps a pasted phrase in the line it's pasted into.
**Also:** the elements' styles are built from the type's definition into a style sheet the editor adds to the page (`adoptedStyleSheets`), not inline styles, so a strict Content Security Policy (T3) won't need to allow inline styles. TipTap moves from the development dependencies to the app's own. The typing benchmark switches to the real editor in 2.3, when the editor has the Enter and Tab it presses. The editor marks what it copies with an attribute of its own (`data-cold-open`), since every editor built on ProseMirror marks its copies with `data-pm-slice`, and text dropped from another app takes the element it's dropped on (code review, PR #58). A page break's id must be `pageBreak`. Pasted text looks for elements with the ids `action` and `dialogue`, which the feature screenplay has; when writers can make their own types (Epic 5), the type will need to say which elements pasted text becomes.
**Alternatives:** warning before leaving, or a stop-gap save of the whole script (code 2.6 replaces); Rename and Delete in the details panel (hidden while it's closed), or clicking the title to rename; bringing 2.4's element picker forward; an empty navigator; a node per element (a schema per type, and a change of element replaces the node); every pasted line becoming action, including the first.

## Writing together uses ProseMirror's own collaboration and a held-open stream (2026-12-18)
**Decision:** spike 2.S ([write-up](spikes/2S-co-editing.md)) compared ProseMirror's own collaboration (`prosemirror-collab`) with Yjs (TipTap's Collaboration extension) on a 150-page script, with two writers in separate browser profiles, in Chromium, Firefox and WebKit. The owner chose (2026-12-18):
- **ProseMirror's own collaboration.** The server keeps one ordered list of changes; a browser whose changes arrive after someone else's takes theirs, re-bases its own and sends again. Each stored change records its writer.
- **"Nothing lost silently"** replaces "nothing lost" for merging offline work: anything a merge has to drop, because the other writer deleted the text it was in, is shown to the writer, who can restore it from the snapshot taken before the merge (2.7, 4.5).
- **Undo** removes my own changes, including anything my co-writer typed inside them (2.8).
- **The live connection** is a held-open stream from a Vercel Function, open only while both writers have the script open, on the free plans already in use. The owner expects about 10 hours a month of writing at the same time.

**Why:** Yjs failed the hard target that both copies always end up identical: in 5 of 13 runs the copies disagreed for good, from an open bug in Yjs's undo (yjs#823, #811, #864; no released fix). It also credited moved text to whoever split or joined a line (35 of 82 words wrong), which would break compare (7.3). ProseMirror kept every copy identical in every run and credited every word correctly, and typing stayed at 8–32 ms with changes arriving (target 50 ms). Its costs are known and can be handled in the app: it loses more when a writer deletes a whole element the other was editing offline (142 of 153 words, against 18 for Yjs), but it reports exactly what it dropped. With a 100 ms network delay added, the stream delivered changes in 0.37 s (95th percentile) against 0.65–0.84 s for polling every half second, and fits roughly 28–90 hours a month of both writers typing hard, against 13–22 for polling.
**Also:** the timings were measured locally with a simulated network, not on Vercel, because only `main` and `dev` deploy; story 4.2 measures them on the `dev` preview. A stream on Vercel learns of the other writer's changes by checking the database a few times a second, as Neon's `LISTEN` needs a direct connection. The stored change list grows about 3 MB per hour of heavy typing, so it is folded into a saved copy regularly, keeping who wrote what (2.6, 7.3).
**Alternatives:** Yjs (above); Yjs without undo (not usable); a patched Yjs (an unreleased fix in a dependency the project can't review fully); polling every half second (simplest, but closer to the 1 s target and fits fewer hours); a new free real-time service (not needed at 10 hours a month).

## The feature screenplay follows Screenplay.com, in a format checked by Zod (2026-12-17)
**Decision:** the feature screenplay's definition (story 2.1, `src/lib/script-types/feature.json`) follows "Basic Screenplay Format" by Chris Huntley at Screenplay.com (owner's choice, 2026-12-17): 1.5-inch left and 1-inch other margins, Courier 12 at 10 characters and 6 lines per inch (54 lines a page), and its table of indents, widths, capitals and blank lines for each element. Where the guide gives a choice or nothing, the definition says so in a note: 1 blank line before a scene heading (the guide allows 1 or 2), a character name that may run to the right margin (no width given), and General laid out like action. Centred text and the forced page break come from the Fountain syntax (fountain.io), which the guide doesn't cover. Measurements are in inches, which must fall on the character and line grid, and indents are measured from the left margin, as in the guide. The format is a Zod 4 schema (`src/lib/script-type-schema.ts`); `checkScriptType` lists every problem with where it is, naming the element, such as `elements[4] ("Dialogue").width: …`. The tests check every built-in definition, so the checker isn't sent to the browser; it will check writers' own types on the server in Epic 5. Story 2.1 was built before spike 2.S, which it doesn't depend on, and "a new project opens in the editor on an empty script" moved to 2.2, the first story with an editor (owner's choice).
**Why:** risk R4 asks each built-in type to cite one public guide, and the free guides disagree. Screenplay.com, from the makers of Movie Magic Screenwriter, is the only one found with a complete, consistent table measured from stated margins, and its 54 lines a page match the layout engine's grid (spike 0.S). Zod is MIT-licensed and widely known, gives typed results and readable errors, and can describe the format as a JSON Schema for writers later. Checking that measurements fall on the grid keeps the page view and the PDF exact.
**Alternatives:** Wikibooks' "Screenplay Format" (openly licensed, but without page margins, right edges or shots); Final Draft's guide (no published measurements); a hand-written checker or Valibot instead of Zod; measuring in characters rather than inches; spike 2.S before 2.1.

## Deleting: a 30-day Recently deleted, a warning red, and the job in 9.4 (2026-12-16)
**Decision:** only the owner can delete a project (story 1.8): from the end of its card's More menu or beside Rename on its page. A small dialog asks to confirm, with Cancel focused, then the list says "Deleted: …" with Undo. Recently deleted is a page of its own, linked below the project list while it has anything, listing each project with the days left and a Restore button; nothing can be removed early (owner's choices, 2026-12-16). Delete is drawn in a new `danger` colour, with `onDanger` for text on it, in every look and theme (owner's choice): one deep red in light themes and one light red in dark themes, each meeting AA on every background, stored per look so any can be changed. A deleted project keeps its row and its co-writer, with `deleted_at` set; the access layer treats it as "not found" for everyone until it's restored, and as gone after 30 days, whether or not the cleanup has run. `removeExpiredTrash()` is built and tested now; the scheduled job that runs it is story 9.4's, which already owns the daily cleanup.
**Why:** a confirmation plus Undo plus 30 days protects against a mistaken delete three times over without slowing a deliberate one. Typing the title would be heavy for something that can be undone. A page of its own keeps the project list about live work. The looks' accents are red in only three of the seven, so a separate warning colour keeps Delete recognisable in all of them. Marking rather than moving the row keeps restore exact, co-writer included. A scheduled job needs a production database to run against, which arrives with the first release; until then nothing is past 30 days.
**Alternatives:** a Recently deleted section on the project list; typing the title to confirm; Delete in the menu only; a message without Undo; "Delete now" in Recently deleted; using each look's accent for Delete; a GitHub Actions schedule now, against the sandbox.

## Renaming and duplicating: a More menu and a dialog, and a copy of what exists (2026-12-16)
**Decision:** each project card has a More menu (⋯) holding Rename and, for the owner, Duplicate; story 1.8's Delete will join them. Rename opens a small dialog with the title selected, on the project list and on the project page. Duplicating stays on the list, where the copy, "<title> (copy)", appears at the top with a message saying it was made (owner's choices, 2026-12-16). Renaming counts as an edit, so the project moves to the top of the list. A copy keeps the title, script type and page count; copying the script, title page, notes and cards moves to the stories that add them (2.6, 6.1, 6.5, 6.6), and renaming from the editor to 2.2. A title too long for " (copy)" is shortened first, so the copy's title stays within 200 characters. The menu and dialog need the page's scripts, unlike the New project form.
**Why:** a menu keeps the cards uncluttered as actions are added, and is the pattern writers know from document apps. A dialog works the same from the list and the project page, and the browser's own modal dialog handles focus, Escape and the page behind it. Staying on the list after duplicating lets the writer rename the copy straight away. Each later story knows what it stores, so it's the right place to copy it.
**Alternatives:** Rename and Duplicate buttons on every card; renaming in place on the card, or on a page of its own; opening the copy after duplicating; keeping the original criteria and marking 1.7 partly done.

## Creating a project: its own page, and the empty script waits for the editor (2026-12-14)
**Decision:** "New project" (story 1.6) is a page of its own at `/projects/new`, posted as an ordinary form, with the script types as cards (the first chosen) and an empty title field with the cursor in it (owner's choices, 2026-12-14). A new project opens on its placeholder project page. The criterion that it opens the editor on an empty script starting with a scene heading moves to story 2.1. Titles are trimmed and up to 200 characters, and the database refuses a blank or longer one too (`projects_title_check`, migration 0005).
**Why:** a page works before its scripts load, keeps the browser's Back button, and suits phones without a pop-up's focus handling. The script's stored form is chosen by spike 2.S, so storing an empty script now would probably be redone. The database check matches the page count's: whatever saves a project, a blank title can't get in.
**Alternatives:** a pop-up over the project list; a dropdown for the script type, or plain text until a second type exists; a title pre-filled with "Untitled script"; storing an empty script now.

## Audit exceptions ended: cross-spawn updated, tar 8 forced on node-pre-gyp (2026-12-13)
**Decision:** the two exceptions from 2026-12-02 ended on 2026-12-12, and both advisories are now fixed rather than extended:
- **cross-spawn** 7.0.6 → 7.1.2, inside ESLint's `^7.0.6` range. It was released 2026-11-29, so it's 14 days old.
- **tar** 7.5.23 → 8.0.2 through an `overrides` entry that applies only under `@mapbox/node-pre-gyp`. Every tar 7 release is affected, and `node-pre-gyp` (latest 2.0.3, through `@vercel/nft`) still asks for `^7.4.0`. The override allows `^8.0.2` rather than one exact version, so Dependabot and `npm update` can still move tar on within tar 8 if a new advisory appears. `.npmrc`'s 14-day rule still applies, and 8.0.2 was the only tar 8 release old enough when this was installed.

`scripts/audit.ts` now has no exceptions, and `npm audit` finds nothing high or critical.
**Why the override is safe:** `@vercel/nft` uses `node-pre-gyp` only to work out where a native module's binary would be (`versioning.js`, `napi.js`, `find`). `node-pre-gyp` loads tar only in its `install`, `package` and `testpackage` commands, which the build never runs. tar 8 still offers `require()`, `extract` and `create`, and needs Node 22 or later (Cold Open uses 24). The production build passes with it.
**Remove the override** when `node-pre-gyp` allows tar 8, or when `@vercel/nft` stops using it. Dependabot won't flag that, so check it when `@sveltejs/adapter-vercel` is next updated.
**Alternatives:** extending the tar exception until `node-pre-gyp` updates (no end date anyone can promise); a newer tar 8 such as 8.1.8 (under 14 days old, against `.npmrc`'s rule); pinning exactly 8.0.2 (a later tar fix would need a hand edit; changed to `^8.0.2` in review, PR #48).

## Project list: a stored page count, and placeholder pages (2026-12-12)
**Decision:** the project list (story 1.5) reads each project's page count from a `page_count` column, which the editor will save with the script (Epic 2); it's 0 until then. The cards lead to a placeholder project page, and "New project" to a placeholder, until the editor and story 1.6 replace them. The owner chose the cards, mixing shared projects into one list, relative dates and the top bar without side panels.
**Why:** pages are laid out in the browser by the layout engine (spike 0.S), so the server can't count them without running it; saving the count with the script keeps the list one quick query. The placeholders keep every link working on the preview, and the project page gives threat T1 its first browser test now rather than in Epic 2.
**Alternatives:** counting pages on the server from the script (needs the layout engine on the server); leaving cards unlinked until the editor (the list couldn't be used by keyboard, and T1 would wait for a browser test).

## Unit tests use a real Postgres for the access rules (2026-12-11)
**Decision:** the project access tests (story 1.4) run against a real, throwaway Postgres 18, not a mocked database. `scripts/unit-test-database.ts` makes a fresh, migrated database for each run: on CI's existing Postgres service, or on a copy of `embedded-postgres` it starts itself (already used by the browser tests).
**Why:** the most important rules (one owner, one co-writer, even when two requests arrive at once) are enforced by the database's own indexes. A mock can't prove that, and a test that races two real requests can. It needs nothing new: no new package, service or account.

## Sign-in: Better Auth instead of Auth.js (2026-12-08)
**Decision:** sign-in uses Better Auth (MIT), with Google as the only way in, in place of Auth.js. It runs through Cold Open's own code: `src/lib/server/auth.ts` sets it up, `src/hooks.server.ts` checks every request, and the tables are ordinary Drizzle tables with ordinary migrations. On top of Better Auth's defaults:
- **The allow-list is checked three times:** before an account is created, on every Google sign-in (with what Google says now), and on every request. An email must be on `ALLOWED_EMAILS` and verified by Google. A missing or empty list lets no one in.
- **Only one sign-in address is reachable from a browser:** the one Google returns to. Better Auth's other 30 or so (passwords, email changes, deleting an account) answer "not found". Sign-in and sign-out are Cold Open's own pages and call Better Auth on the server.
- **Little is kept:** Google's tokens are blanked before they're saved, IP addresses aren't recorded, and telemetry is off.
- **Every page needs a signed-in writer** except a short list (`src/lib/server/sign-in.ts`), so a new page is private unless it's added there.
- **CI signs in through a fake Google,** not a stand-in session. The browser tests run the real sign-in code end to end, and only Google's two steps are faked (`e2e/fake-google.ts`): the sign-in page, and the token exchange on the server. The fake checks that the app sent PKCE and the right return address. A real Google sign-in is checked by hand on the preview.

**Why:** Auth.js, chosen at planning, supports SvelteKit 1 and 2 only, and Cold Open is on SvelteKit 3. Forcing it in would run the most sensitive code on an unsupported pairing. Auth.js also joined Better Auth in 2025 and gets only small fixes now, and its core is still 0.x. The owner compared Better Auth with Arctic plus hand-written sessions (smaller, all code ours) and chose Better Auth because **public users are the long-term goal** once the owner and partner have tested the app: Better Auth already has the other sign-in methods and account features public sign-up would need, so going public won't mean swapping libraries. It's also the most-used option now (about 21 million downloads a week in December 2026, against 9 million for Auth.js's Next.js package and 66 thousand for its SvelteKit one).
**Also:**
- `scripts/check-licenses.ts` now works out what ships by following dependencies (`scripts/shipped-packages.ts`) instead of npm's `dev` flag. Better Auth names SvelteKit, Vitest and drizzle-kit as optional peers, which made npm count those development tools as shipped, and the check failed on lightningcss (MPL-2.0, allowed in development tools only).
- Browser tests need a database now. CI's browser job gets the same throwaway Postgres service as the checks job. On a computer without Postgres, `e2e/test-database.ts` runs a real Postgres 18 from the `embedded-postgres` package (MIT, development only). PGlite, Postgres compiled to WebAssembly, was tried first and dropped: its connection multiplexer mixed up queries from the app's connections when they overlapped ("bind message supplies 6 parameters, but prepared statement requires 3").
- Two browsers creating the same new account at the same moment makes one of them fail ("unable_to_create_user"). A writer can only hit this on their very first sign-in, and signing in again works, so it's left. The browser tests sign each test account in once before they start (`e2e/accounts.setup.ts`).
**Alternatives:** Auth.js forced past its version range (unsupported); Arctic with our own sessions (least code to trust, but more to build when going public); a paid sign-in service such as Auth0 or Clerk (a new account, and costs at scale).

## Writing essentials added before the editor is built (2026-12-07)
**Decision:** a gap check of the plan against what writers expect found seven missing features, and the owner added all of them:
- **Bold, italic and underline (2.11),** and only those: no fonts, sizes, colours or strikethrough. Kept through the page view, PDF, Fountain and FDX. Spike 2.S tests them.
- **Find and replace (2.12).**
- **An expired sign-in never loses work (2.6):** changes stay on the device until the writer signs in again.
- **Automatic (CONT'D)** when the same character speaks again after action (3.1), on by default and switchable per project, plus (V.O.), (O.S.) and (CONT'D) in auto-complete (2.5).
- **Fountain import keeps private notes private (3.7):** notes, commented-out text, sections and synopses never become printed action. Forced page breaks and centred text exist in the editor (2.1, 3.1).
- **Spell check** works in the editor (2.2).
- **Download all my scripts (8.7)** as Fountain and PDF.

**Why:** the owner's choice (2026-12-07). Writers use emphasis, and Fountain and FDX carry it, so leaving it out would drop text styling on import. Adding styles to the document model now is small; adding them after saving and co-editing exist would change both. The other items are what writers expect from any script app, and the download means the writer's work never depends on a free hosting plan.
**Also:** production revisions (coloured pages, revision marks, locked pages), focus mode and script statistics go under Later. Revisions belong to scripts in production, a v1 non-goal.
**Alternatives:** rich formatting with fonts and colours (breaks the standard script format); leave styles until import and export (would change the saved format after real scripts exist).

## Co-writing with one partner is a core goal (2026-12-07)
**Decision:** the owner writes with a partner, so writing together moves from a non-goal to a goal of v1.0.0. A project has one owner and at most one **co-writer**; there are no other roles. The co-writer is on the allow-list. The plan changes in four ways:
- **Spike 2.S, before the editor:** chooses a document model that merges changes from two writers and from offline work, tested with two browsers. It compares ProseMirror's own collaboration with Yjs.
- **Story 1.4** becomes project members, roles and access: the owner and co-writer roles, checked on every query and action.
- **A new Epic 4, Writing together,** straight after v0.1.0: adding and removing the co-writer, writing at the same time, seeing who's here with live cursors, comments, and merging offline work. Former Epics 4–9 become 5–10.
- **Basic Fountain import (3.7) before v0.1.0,** so existing scripts can come in at first real use. Former 3.7 and 3.8 become 3.8 and 3.9. Imports in other types, and FDX, stay in the import and export epic (now Epic 8).

**Why:** the owner's choice (2026-12-07). Co-writing was first left as room in the design (below). The owner writes with a partner, so it's core. Choosing the document model before Epic 2 means autosave and offline writing are built on it from the start, and real scripts saved from v0.1.0 never need moving to a new format. Merging replaces the "which copy to keep" dialog, which two writers would hit constantly.
**Also:**
- **Fountain:** the owner and partner write in Fountain, so it's the import that comes first.
- **No co-writing in the demo.**
- **Open item, decided after the spike:** if the free plans already in use (Vercel Hobby, Neon Free) can't carry a live connection for two writers, the owner chooses between one new free service and near-live syncing every few seconds.
**Alternatives:** keep co-writing out of v1 (doesn't fit how the owner writes); build it after v1.0.0 (real scripts would then need moving to a new document model); viewer and commenter roles (not needed for one partner, and each role adds tests and rules).

## Preferences in cookies, not local storage (2026-12-07)
**Decision:** the look, theme and side-panel state are kept in four small cookies. The server reads them and writes the look and theme onto `<html>` before the page is sent, and draws collapsed panels collapsed.
**Why:** the first paint is already right. With local storage, the server can't see the choice, so every page would flash Typewriter (or the open panels) until its script ran, or need an inline script, which the content security policy would have to allow. Cookies also give story 1.3 a natural place to fall back to when no one is signed in.
**Also:** the cookies hold no personal data, so they aren't `HttpOnly`: the page sets them itself when a choice is made. They're `SameSite=Lax`, and `Secure` over HTTPS.
**Alternatives:** local storage with an inline script in `app.html` (a CSP exception, and the panels would still flash); the address (`?theme=`, as the mockups had), which every link would have to carry.

## Choosing a look: at first sign-in, then from Settings, saved to the account (2026-12-07)
**Decision:** a writer chooses a look on a welcome screen the first time they sign in, and can change it at any time from a Settings menu in the top bar, which also holds the theme. The look is saved to the account, so it's the same on every device. Story 1.1 builds the Settings menu alongside the app shell, remembering the choice on the device; a new story 1.3, straight after sign-in (1.2), moves it to the account and adds the welcome screen. Stories 1.3–1.7 become 1.4–1.8.
**Why:** the owner's choice (2026-12-07). The look and theme share one menu and one way of remembering a choice, so they're built together with the shell. Saving to the account needs sign-in and a user record, so that part has to follow 1.2.
**Also:** the theme stays per device, because by default it follows each device's own light or dark setting. Signed out and in the demo, the look is remembered on the device.
**Alternatives:** a separate Settings page (takes the writer away from the script); a section in the details panel (hidden while the panel is closed); remembering the look only on each device (no database work, but each new device starts in Typewriter).

## Design tokens as CSS custom properties, generated from the palettes (2026-12-03)
**Decision:** each look's colours live in `looks.ts`, and `npm run design:looks` writes them to a static `looks.css`, keyed by `data-look` and `data-theme`. Shared tokens (fonts, type sizes, corners, shadows) are written by hand in `base.css`. Four base components use only these tokens. A unit test fails on a colour written anywhere else.
**Why:** one source for the palettes, so the contrast test checks exactly what's shipped, and a unit test fails if the CSS file falls behind. A static stylesheet is cached by the browser and needs no inline styles. A look can apply to any element, so the mockup shows each look inside a page that has the default.
**Also:** the base rules use border-box sizing and remove the browser's default page margin. This fixed the mockup's page shape (it was shorter than US Letter) and a white edge round it.
**Alternatives:** an inline `<style>` built on every request (the mockups' old way: not cached, and needs `{@html}`); a Vite plugin generating the CSS at build time (hidden magic for a 14-palette file); hand-written CSS parsed by the contrast test (two places to keep in step with the look names).

## A look changes colours only; every look shares one layout (2026-12-03)
**Decision:** a look is a pair of palettes (light and dark) and nothing else. All seven share one layout, one interface font (the system font: Segoe UI on Windows), one set of shapes and the same placement for every button and panel. The shared layout uses each look's accent where it matters: a line across the top bar, the current scene, the active tab, the save light, the main button, and a faint wash behind the page. Page zoom (50–200% in steps, plus Fit width) is part of the shared top bar.
**Why:** the owner's choice (2026-12-03), to avoid long-term support costs. With per-look shapes and fonts, every new component would need seven variants and every layout change seven checks. Colours only means each component is built and tested once, and a new look is one palette that the contrast test checks automatically.
**How:** a browser test checks that every look puts the top bar, its buttons, the panels and the page in exactly the same place.
**Alternatives:** per-look corners, label styles and fonts, as first mocked up. Rejected for the support cost.

## Seven looks, Typewriter by default, choosable at launch (2026-12-03)
**Decision:** after seeing the three mockups, the owner kept all three and asked for more. **Typewriter** is the default look. The others are **Studio**, **Minimalist** and four new drafts: **Library** (forest green, brass), **Midnight** (navy, moonlight cyan), **Noir** (black, white, one red accent) and **Golden hour** (dusty rose, plum, coral). Writers can choose any of them from launch (v0.1.0), not later. The short names replace "Film studio", "Classic typewriter" and "Quiet and minimal". This replaces the "one at launch, the others later" decision below.
**Why:** the owner's choice (2026-12-03): they liked every direction. The colour roles were already shared by every look, so each extra look is a palette, and every palette is contrast-checked by a unit test.
**Cost:** each screen can be drawn 14 ways (seven looks, light and dark). The new looks are drafts until the owner reviews them on the preview.

## Three looks to choose from: one at launch, the others later (2026-12-03)
**Decision:** story 0.10 mocks up three looks rather than variations of one: **film studio** (warm charcoal, amber tally-light accent, slate-board labels), **classic typewriter** (cream paper, serif type, ribbon-red accent) and **quiet and minimal** (hairlines, muted greys, teal accent). Each has a light and a dark theme and its own accent. The owner picks one to launch with. The other two may come back later as styles a writer can choose from, so the design tokens are named by role (workspace, surface, accent, ink and so on) and each look is a full set of them, not a set of overrides.
**Why:** the owner's choice (2026-12-03): choosing a style would be fun for writers, but building and testing three looks before launch isn't needed.
**How:** the mockups are hidden sandbox-only pages on the `dev` preview, so they can be compared on a real phone with the real font. They're static: nothing edits or saves. Every colour pair they use is checked for WCAG 2.2 AA contrast in a unit test, and each look passes axe in both themes.
**Alternatives:** standalone HTML files in the repo (can't be tried on a phone without a server); image mockups (can't show the drawers, the theme toggle or real type).

## Fonts may use the SIL Open Font License (2026-12-03)
**Decision:** the license check allows OFL-1.1 for `@fontsource/*` font packages, and nowhere else. The first is `@fontsource/courier-prime`, the script font chosen at planning.
**Why:** OFL fonts may be bundled, embedded and shipped with any software, including MIT software. The font keeps its own license and can't be sold on its own. It isn't a software license, so it stays limited to fonts.
**Alternatives:** copying the font files into `static/` (no version pin or Dependabot updates, and it would skip the license check); a system Courier (looks different on every device, and the PDF in story 3.4 needs the same font as the page view).

## Audit exceptions until 2026-12-12 (2026-12-02)
**Decision:** on 2026-12-02, CI's `npm audit` step failed on three new advisories (pull request #31):
- **ws** (high, memory exhaustion through unlimited automatic pong replies), through Lighthouse and Vitest's browser runner. The fixed 8.23.0 and 7.5.14 were 20 days old, so they're installed now.
- **cross-spawn** GHSA-ghv9-86vm-4v8m (critical, command injection when spawning Windows batch files), through ESLint. The fix, 7.1.1, came out on 2026-11-28.
- **tar** (high, 19 advisories about extracting hostile archives), through `@sveltejs/adapter-vercel` → `@vercel/nft` → `@mapbox/node-pre-gyp`. The fix, 8.0.2, also came out on 2026-11-28, and it's a major version that `node-pre-gyp`'s `^7.4.0` range doesn't allow.

cross-spawn and tar are accepted until **2026-12-12**, when their fixes are 14 days old (owner's choice, 2026-12-02):
- Both are in development and build tools only. `npm audit --omit=dev` finds nothing high, and the app's own dependencies are unaffected.
- ESLint never spawns batch files from untrusted input.
- Vercel's file tracer reads files but never extracts archives.

Rather than dropping dev tools from the CI check, `npm audit` now runs through `scripts/audit.ts` (`npm run audit:check`). It still fails on every high or critical advisory except the packages it names, and each exception ends on its date. A new advisory in any dev tool still fails CI, and on 2026-12-13 these two fail again unless they're fixed. On 2026-12-12: update cross-spawn, see whether tar 8 can reach `node-pre-gyp` (an override, or a newer adapter), then remove both exceptions.

The other options were to leave every pull request failing until 2026-12-12, or to install the 4-day-old fixes early and break the 14-day rule.

## Performance budget (2026-11-26)
**Decision:** how story 0.9 checks speed and size in CI:
- **The typing benchmark types into a hidden test page, not a stand-in.** The real editor doesn't exist until Epic 2, so `/bench/typing` holds a plain TipTap editor with the six screenplay elements and a generated 150-page script (owner's choice, 2026-11-26). Only the sandbox serves it. Production answers "not found", proven by a browser test. TipTap arrives a little earlier than planned, and only that page loads it. When Epic 2's editor lands, the page switches to it, so the budget guards the real editor from its first line. Two alternatives were turned down: building the tooling now but enforcing the limit only in Epic 2, and moving the benchmark into Epic 2.
- **The benchmark is the spike's, rewritten with tests.** The sample generator (`src/lib/bench/sample-script.ts`) is seeded, so every run types into the same script. It has unit tests, including its page estimate. It types about 120 keys at the start, middle and end, one every 30 ms, and measures each keystroke to the next paint. Chromium at full speed fails the build above 50 ms at the 95th percentile, across all three positions. The same run with the CPU 4× slower is reported in the run summary, not enforced, as decided after the spike.
- **Lighthouse runs from a Playwright test, without Lighthouse CI.** `@lhci/cli` brings in `proxy-agent` → `basic-ftp`, with four high advisories that would fail `npm audit`. Plain `lighthouse` doesn't, and the test asserts the budget itself. Each page runs 3 times on Lighthouse's mobile settings, and the middle result is checked against `perf/budget.ts`: Largest Contentful Paint under 2.5 s, Total Blocking Time under 200 ms, and JavaScript under 100 KB gzipped (250 KB for the editor page, from Epic 2). It uses Playwright's Chromium against the same production build as the browser tests. Vite's preview server gzips like Vercel, so the sizes compare.
- **Lighthouse is held at 13.5.0.** 13.6.0 adds `@sentry/node` 11, which brings in the Sentry CLI under FSL-1.1, a source-available license the license check rightly refuses. Dependabot ignores 13.6 and later until a release drops it.
- **Both run in the browser-test job, not a new one.** That job already installs Chromium, and a new job name would mean changing both rulesets and Vercel's Deployment Checks. The perf tests run after the browser tests, one at a time, so the timings have the runner to themselves. The job's limit went from 20 to 25 minutes.
- **No browser cache.** The browser install usually takes under a minute, but took 4–12 minutes in 3 of the 24 runs checked (2026-11-23 and 2026-11-26). The slow part was Ubuntu's package mirror installing the browsers' system libraries, which caching the browsers wouldn't avoid. Playwright's Docker image would, but it must match the Playwright version exactly, and nothing would keep the two in step. Revisit if it happens more often.
- **Calibration against the spike:** on the spike's own machine (Intel Core i9-13900K, 64 GB), the benchmark measured 17–18 ms at the 95th percentile at full speed over four runs, the same as the spike's 18 ms, and 38–49 ms at 4× slower, against the spike's 50–56 ms for an editor with no page breaks. The 4× figure varies more from run to run, which is one reason it is reported rather than enforced.
- **Calibration on the CI runner** (GitHub `ubuntu-24.04`, pull request #25, run 45768133520): 18.3 ms at the 95th percentile at full speed and 34.3 ms at 4× slower, over 357 keystrokes each. `/` measured the same as locally: LCP 1,358 ms, TBT 0 ms, 37.3 KB of JavaScript. **What this shows:** at full speed both machines sit at about one screen frame (16.7 ms at 60 Hz). The measurement waits for the next paint, so below a frame it measures the frame rate, not the CPU, and a faster machine can't score lower. The runner and the spike's desktop therefore read the same today. The check starts to tell machines apart only once a keystroke's work outgrows a frame, which is well below the 50 ms limit, so the limit still catches a real slowdown. The 4× run is where differences show.
- **Proof that both checks fail (2026-12-02):** a throwaway branch, `test/perf-breach`, lowered the typing limit to 5 ms and `/`'s JavaScript limit to 10 KB. Its CI run (46981410045) failed at the performance step only: typing measured 18.4 ms against 5 ms, and `/` measured 37.3 KB against 10 KB. The branch was then deleted, without a pull request.

## Database sandbox set up (2026-11-16)
**Decision:** how story 0.8 was finished and proven on the real services:
- **Neon was created through Vercel and left unconnected** (see [services.md](services.md#neon)). Vercel's "Connect Project" would have added a `DATABASE_URL` for Neon's default database to Production and Preview, which the app refuses anyway.
- **Postgres 18 in CI, to match Neon.** The CI service moved to `postgres:18.4-alpine`, the newest 18.x image at least 14 days old on 2026-11-15, following the same rule as npm packages.
- **Proof that a preview without settings fails (2026-11-15):** pull request #15 merged into `dev` before any Vercel settings existed. The preview build (`2a11b16`) failed with: "[plugin cold-open-vercel-settings-check] Error: Cold Open's settings are wrong: - APP_ENV: Missing. Set it to sandbox or production. - DATABASE_URL: Missing. Run `npm run db:paste-url` to set it locally." Pull request #17's merge (`5259f76`) failed the same way.
- **Proof of the sandbox locally (2026-11-15):** `npm run db:paste-url` saved the pooled `cold_open_sandbox` string without showing it and connected. `npm run db:migrate` ran twice with nothing to apply. The local app showed the SANDBOX badge.
- **Proof of the preview (2026-11-16):** with `APP_ENV=sandbox` (Config) and `DATABASE_URL` (Secret) scoped to the `dev` branch, and `APP_ENV=production` on Production, the `5259f76` preview was redeployed. It built and showed the SANDBOX badge above the page, checked on the owner's phone at `cold-open-git-dev-kfraker.vercel.app`.
- **One slip, fixed at once:** a screenshot of Vercel's add-variable form showed the sandbox connection string, password included, before it was switched to Secret. It was never saved that way. The sandbox role's password was reset in Neon straight away, and the new string went into Vercel and `.env` by Copy snippet only. The sandbox holds no real data. Lesson, now in the setup steps: switch the type to Secret before pasting, and never screenshot that form.
- **Production's `DATABASE_URL` was added on 2026-11-25:** the pooled string for the `cold_open` database on Neon's `main`, pasted from Neon's Copy snippet straight into Vercel as a Secret, Production only. Vercel refuses a Git branch on a Production variable, so it has none. Nothing has used it yet. The next release to `main` is its first real check: the build's settings check fails that release if the string names any database other than `cold_open`.

## Database sandbox (2026-11-09)
**Decision:** for story 0.8:
- **The database name is the guard.** The sandbox database is called `cold_open_sandbox` and exists only on Neon's `dev` branch. Production's is `cold_open`, only on `main`. The app and the scripts check `APP_ENV` against the database named in `DATABASE_URL`, so a sandbox handed production's connection string refuses to start, before it connects. Neon's default `neondb` is refused too, which avoids a trap from Sweat Equity, where Neon's Connect dialog had quietly picked another database. A table recording which environment a database is was considered. The name check needs no schema, works before any migration has run, and never needs a connection.
- **Two settings, required everywhere, with no defaults:** `APP_ENV` (`sandbox` or `production`) and `DATABASE_URL`. With no default, nothing can fall back to production. SvelteKit 3 checks each one, declared in `src/env.ts`, during the build and when the app starts. `src/hooks.server.ts` checks they agree when the app starts: the database matches `APP_ENV`, a Vercel preview is a sandbox, and Vercel production is production. On Vercel, that agreement check also runs during the build (`vite.config.ts`). A production deployment with crossed settings never builds, so it can't be promoted.
- **A preview without a database setting fails at the build.** Only `dev` deploys at all (`vercel.json`), and its database setting is scoped to the `dev` branch. Any other preview would have no `DATABASE_URL`, and SvelteKit would stop its build.
- **postgres.js as the driver.** It's one package with no dependencies, released under the Unlicense. It talks to Neon's pooler from Vercel's Node functions and to plain Postgres in CI, so CI tests the same driver production uses. Neon's own serverless driver would need a WebSocket proxy in CI. The pooler needs `prepare: false`.
- **A connection string may carry only `sslmode` and `channel_binding` after `?`,** the settings in Neon's snippet. postgres.js passes any other setting to the server, so `?database=cold_open` would connect to production whatever the name check saw (found in code review). `channel_binding` is dropped before connecting, because postgres.js would pass it on too.
- **Pooled for the app, direct for migrations.** Migrations can need a session, which Neon's pooler doesn't keep. The direct address is the pooled one without `-pooler`, so it's worked out rather than stored as a second secret.
- **Migrations are tested in CI against a throwaway Postgres**, in the `checks` job, which is already a required check, so the rulesets don't change. CI checks that the migration files are consistent (`drizzle-kit check`), and that the schema and migrations agree: it generates, then fails if that produced anything new. Then it applies the migrations to an empty database and applies them again, expecting nothing new. The Postgres image is pinned by digest, like the actions. Dependabot doesn't watch service images, so it's updated by hand.
- **The migration test doesn't run locally.** The development PC has no Postgres and no Docker. It was checked once against a temporary in-memory Postgres (PGlite) on 2026-11-09: an empty run, one migration applied, a second run applying nothing, and both refusals. PGlite wasn't added to the project, because its socket server releases weekly with exact version pins, which clashes with the 14-day rule. CI runs the test on every push.
- **No tables yet.** The first tables come with sign-in in Epic 1. Until then the test applies an empty set of migrations, and its real proof is a deliberate failure on the story branch, below.
- **Proof (2026-11-09), on pull request #15:** commit `891b0e1` passed every check. Commit `4334dab` added a table to the schema without a migration. The "Migrations match the schema" step failed: generating produced a new migration file. Every other check passed. Commit `ffa920a` then added a migration for that table that matched the schema, but whose SQL referenced a table that doesn't exist. The schema check passed, and the step that applies migrations failed on the bad query. Both commits were reverted in the next commit, leaving the schema empty again.
- **No production migrations yet.** `npm run db:migrate` refuses anything but the sandbox. Before the first table reaches production (Epic 1, before v0.1.0), a guarded process is designed: a Neon snapshot first, run by the owner, before the release merges. Production has no tables until then.
- **Production gets its settings now, though nothing reads the database yet.** The app requires both settings, so without them the next release wouldn't build. On Vercel, both connection strings are Secret variables (called Sensitive when this was written), which can't be read back after saving. That avoids Sweat Equity's readable production password.
- **Connection strings are never shown.** Locally, `npm run db:paste-url` reads the clipboard after Neon's Copy snippet. It refuses anything but the pooled sandbox database, saves it to `.env`, clears the clipboard, and checks that the database answers. It also refuses a value that `.env` would misread, such as one containing `$`, which Vite would expand. Nothing it prints includes the string, host or password. Errors from the driver are printed with those parts replaced by `[hidden]`. On Vercel, the owner pastes from Neon straight into the setting.
- **One more accepted advisory:** esbuild GHSA-67mh-4wv8-2f99 (moderate), through `drizzle-kit` → `@esbuild-kit/esm-loader` → `esbuild@0.18.20`. It affects esbuild's development server, which drizzle-kit never starts, and drizzle-kit is a dev tool that never ships. `npm audit` now reports 21 findings (4 low, 17 moderate, none high), all from four dev-tool advisories. It's rechecked on 2026-11-11 with the other three.

## Held-back major versions (2026-11-09)
**Decision:** Dependabot skips major versions of two packages, listed in `.github/dependabot.yml`:
- **`@types/node` stays on 24,** because Node is pinned to 24. Types for a newer Node would let code use APIs the runtime doesn't have. Dependabot's 24 → 26 pull request (#8) passed CI but was closed for this reason. It moves when the Node pin moves, in the same pull request.
- **`typescript` stays on 6.** Dependabot's TypeScript 7 pull request (#9) failed CI at `npm ci`: `svelte-check@4.7.7` accepts TypeScript `^5.0.0 || ^6.0.0` only. The ignore rule hides future TypeScript majors, so the check moves to `svelte-check`: whenever Dependabot proposes a `svelte-check` update, its `peerDependencies` are checked, and the hold ends once they accept TypeScript 7. Either way it's reviewed again by 2027-02-09.
- Minor and patch updates of both still arrive as usual.

## Previews and the deploy gate (2026-11-09)
**Decision:** for story 0.7:
- **Only `main` and `dev` get Vercel deployments.** `vercel.json` turns deployments off for every other branch (`"**": false`; a branch deploys if any matching rule is `true`). That matches the release path (local, then the `dev` preview, then production) and saves the free plan's build time. Story branches are tested locally and by CI.
- **Vercel installs with `npm ci`,** exactly as CI does, so a deployment uses the locked versions and fails if the lockfile is out of step.
- **Deployment Checks hold production until all four required checks pass on `main`.** The rulesets already stop failing code reaching `main`, so the gate is a second net: it catches a failure after the merge, such as a merged result that behaves differently or an intermittent test.
- **How the gate is proven:** because nothing failing can reach `main` by pull request, the proof used a temporary CI step that failed on every CI run on `main`. Story branches and `dev` skipped it, so the release pull request passed, and the merge into `main` failed CI on purpose. A second release, without the step, shows production going live once the checks pass. Nothing was loosened.
- **CI runs on `main` and `dev` always finish.** A newer push only cancels a story branch's older run. Otherwise a quick second merge would cancel the first commit's checks, and the gate would hold that deploy forever.
- **No version number or tag for setup merges into `main`.** Merges before the app is usable carry no version. The first numbered release is v0.1.0, after Epic 3.
- **Proof (2026-11-09):** release A (pull request #5) merged `dev` into `main` as commit `3730935`. The `checks` job failed at the deliberate step, its first, so its lint, types, unit test, license and audit steps didn't run on that commit. The browser tests and both CodeQL checks passed. Vercel built the production deployment and marked it "Checks for Deployment have failed", and didn't promote it: `cold-open-bay.vercel.app` still returned 404. The step was then removed. Release B (pull request #12) then merged `dev` into `main` as commit `eef5960`, without the step. All four checks passed, Vercel promoted the deployment, and `cold-open-bay.vercel.app` returned 200 with the placeholder page.
- **The first `dev` preview was created by hand.** PR #4 merged before the Vercel project existed, so Vercel → Deployments → Create Deployment (branch `dev`) built it. It succeeded and was checked on a phone.
- **The preview acceptance criterion is reworded** to "checked on a phone": a deliberate failure on `dev` can't be shown either, because `dev` also requires passing checks.

## Security scanning and branch protection (2026-11-05)
**Decision:** for story 0.6:
- **Dependabot version updates go to `dev`, weekly, with a 14-day cooldown.** That matches `min-release-age=14`. They include indirect dependencies, so fixes deep in the tree (like the accepted advisories below) are proposed too. Minor and patch updates are grouped, so a normal week brings at most one npm pull request and one for Actions.
- **Known gap: the cooldown covers the package being bumped, not everything its lockfile update brings along.** A Dependabot pull request could pull in a sub-dependency newer than 14 days, and CI's `npm ci` installs exactly what the lockfile says without checking ages. For now, Dependabot lockfile diffs are reviewed before merging. A CI check of every locked package's publish date is a possible follow-up.
- **Dependabot security update pull requests are off; alerts are on.** GitHub always opens security update pull requests against the default branch (`main`), which would skip `dev` and the preview. Instead, an alert is visible at once, `npm audit` fails CI on a high or critical finding, and the fix goes through `dev` like any other change.
- **If a high or critical advisory blocks CI and its fix is under 14 days old:** CI fails on every branch until it's dealt with, which is intended. Either install the fixed release early on a branch off `dev` with `npm install <package>@<version> --min-release-age=0`, or, if the advisory can't affect Cold Open, accept it for a fixed time and adjust the CI audit step until then. Either way the exception and its end date are logged here.
- **CodeQL as a workflow file, not GitHub's default setup.** The file is in the repo, pins its actions to commit SHAs like the rest of CI, and uses the `security-extended` queries. It scans the TypeScript and JavaScript and the workflow files.
- **Rulesets instead of classic branch protection.** Rulesets can block a merge on open CodeQL alerts, and their JSON is kept in `.github/rulesets/` as the record of what's set.
- **No required approvals on `main`.** There's one maintainer, and GitHub doesn't let you approve your own pull request. The human check is that the owner merges every pull request by hand. Required checks still apply to everyone, with no bypass.
- **Branches don't have to be up to date before merging.** Each merge of `dev` into `main` adds a merge commit that `dev` lacks, so requiring up-to-date branches would mean an extra sync before every release. As long as `main` only receives `dev`, CI on `dev` tests exactly what's merged. If a fix ever lands on `main` another way, `main` is merged back into `dev` straight after.
- **`dev` requires pull requests and the same checks.** Story branches and Dependabot updates reach `dev` only through a pull request, so every change gets the pull request CodeQL scan and the Definition of Done checklist.
- **Proof:** on 2026-11-05 a throwaway commit pushed straight to `main` as the repo owner was refused (`GH013: Repository rule violations`: a pull request is required, 4 of 4 required checks are expected, and code scanning results are awaited). `main` was unchanged. The rulesets report `current_user_can_bypass: never`.

## CI pipeline design (2026-11-03)
**Decision:** for story 0.5:
- **Coverage floor:** Vitest coverage thresholds act as the floor. They start at 100% for shared code (`src/lib`). A local run that beats the floor raises it, rounded down, by rewriting `vite.config.ts`, so the higher floor is committed with the work. CI never rewrites it. Lowering it is always a visible change to that file. Pages and routes are covered by browser tests and user flows, not line coverage.
- **Codecov not yet:** Codecov isn't connected yet. The floor enforces "coverage can't drop" without it, and the totals appear in each run's summary. Codecov would add coverage comments on pull requests, but it needs the owner to sign in at codecov.io, so it's an optional follow-up.
- **No browser cache in CI:** Playwright's docs advise against caching browsers, since restoring takes about as long as downloading, and Actions minutes are free for public repos.
- **Browser tests:** all five browser projects run in one job, so the flow report sees every result at once. Splitting them across jobs can come later if the run gets slow.
- **No retries:** a test that passes only on a second try is a bug to find, not to hide.
- **Flow coverage:** the flow list is data (`e2e/flows.json`), and tests prove flows with Playwright tags. `docs/user-flows.md` is generated from a real run. A covered flow-by-device pair that loses its test fails CI.
- **License rule:** permissive licenses are allowed everywhere, MPL-2.0 only in development tools, and nothing else.
- **`npm audit`:** fails on high and critical findings.

**Why:**
- Every check fails on a real problem, with no paid service and no manual step.
- MPL-2.0 is file-level copyleft. `axe-core` uses it, and it's fine to use unchanged as a test tool, but it shouldn't be bundled into the app without a deliberate decision.
- A moderate advisory in a build tool shouldn't block every push. A high one should.

## App skeleton tooling choices (2026-11-03)
**Decision:** for story 0.4:
- **Adapter:** SvelteKit's `adapter-auto`, with the Vercel adapter also installed at a pinned version. The auto adapter uses it when building on Vercel and does a plain build everywhere else.
- **Pre-commit hooks:** Lefthook alone. It hands only the staged files to Prettier and ESLint, re-stages Prettier's fixes, and hides unstaged edits while it runs (tested with a partly staged file), so lint-staged isn't needed.
- **Release age:** `.npmrc` sets `min-release-age=14`, so every install, including `npm update` and Dependabot's lockfile updates run locally, refuses releases under two weeks old.
- **Install scripts:** none approved. npm 11 blocks dependency install scripts unless they're approved. The only one is Lefthook's `postinstall`, and the project's own `prepare` script already installs the hooks.
- **Markdown formatting:** Prettier formats code, config and YAML, but not Markdown.
- **Node:** pinned to 24.18.0 in `.nvmrc`, with `engines` allowing any 24.x from that version up.

**Why:**
- The Vercel adapter creates symbolic links, which Windows refuses without Developer Mode, so a local build failed. Keeping it installed stops the auto adapter from downloading an unpinned copy at deploy time.
- One hook tool is simpler than two and does the same job.
- A rule in a setting can't be forgotten the way a documented `--before` flag can.
- Install scripts are the most common way a hijacked package runs code on a developer's machine.
- Prettier pads every table cell to the widest one. In docs like `risks.md` that makes rows hundreds of characters long, and any wording change rewrites the whole table in the diff. GitHub renders Markdown the same either way.
- Node 24 is the current long-term support line.

## Accept three dev-tool advisories until their fixes are two weeks old (2026-11-03)
**Decision:** `npm audit` reports 19 findings (16 moderate, 3 low). They all come from three advisories in build-time tools: `minimatch` (a slow pattern match, through ESLint), `glob` (through the Vercel adapter's file tracer) and `deepmerge` (through the Svelte Vite plugin). They're accepted for now and rechecked on 2026-11-11.

**Why:**
- None of them ships to users or handles user input. They only process glob patterns and config the project writes itself.
- The fixed `minimatch` and `glob` releases came out on 2026-10-27 and 28. That's inside the project's rule that a release must be two weeks old before it's installed. The rule protects against hijacked releases, which are a bigger risk than these advisories.
- `deepmerge` has no fixed release.
- The `npm audit` step in CI (story 0.5) will fail on high and critical findings, so these moderate ones won't block it. Dependabot (story 0.6) proposes updates to indirect dependencies too, so it will propose the fixes once they're 14 days old.

## Go with TipTap and our own layout engine; update page breaks on a typing pause (2026-11-03)
**Decision:** following [spike 0.S](spikes/0S-layout.md):
- the editor is TipTap, with page breaks drawn as decorations from one shared layout engine;
- breaks are recalculated about 150 ms after typing pauses, and move along with the text in between;
- the typing target is enforced in CI in Chromium at full speed on GitHub's standard runner, and the 4×-slower result is reported but not enforced.
**Why:** the spike measured 7–31 ms at the 95th percentile in Chromium, Firefox and WebKit, at full speed and at 2× slower, with zero wrapping mismatches across 2,725 elements. Recalculating on a pause took most of the page-break cost off each keystroke. At 4× slower, the editor itself is about 50 ms on a 157-page document. Enforcing that would mean rendering the script in sections, which is a large change for budget hardware the owner doesn't write on. The original "mid-range laptop profile" couldn't be checked in CI, so the target now names a machine CI actually runs on.
**Rejected:** `content-visibility: auto`, measured slower. A separate page preview instead of pages in the editor: not needed, since the main approach works.

## Live at coldopen.kfraker.dev, set up before v0.1.0 (2026-11-03)
**Decision:** the live site's address is `coldopen.kfraker.dev`, a subdomain of the owner's portfolio site. It's set up in story 3.8 (renumbered from 3.7 on 2026-12-07), before the first release, rather than at v1.0.0.
**Why:** a subdomain is free and ties the app to the portfolio. Setting it up before v0.1.0 means Google sign-in is registered once, on the final address, and the address shared with reviewers never changes.

## Encrypt backups before they leave the CI runner (2026-11-03)
**Decision:** the daily `pg_dump` is encrypted with age, using a public key kept in the repo, before it's saved as a GitHub Actions artifact. The private key stays offline with the owner.
**Why:** artifacts on a public repo can be downloaded by any signed-in GitHub user, and the scripts are unpublished creative work. Paid backup storage isn't needed: encrypted artifacts are free and the restore can be tested.

## Spike the page layout before building the editor (2026-11-03)
**Decision:** before the real editor is built, a short, throwaway proof of concept checks that TipTap and a prototype layout engine can paginate a 150-page script while typing stays under 50 ms.
**Why:** a page-accurate view inside a rich-text editor is the project's biggest technical unknown. Finding out it's too slow after Epics 2–3 are built would be expensive. One or two sessions now settles it.

## Make PDFs in the browser (2026-11-03)
**Decision:** PDF export runs in the browser, using the same layout engine as the on-screen page view.
**Why:** there are no server time limits on Vercel's free plan to worry about, scripts don't leave the device to be exported, it works offline, and the PDF's pages always match what's on screen.

## Leave room for co-writing, but don't build it (2026-11-03)
**Decision:** projects have a membership table, though only the owner is a member for now. Edits are saved as editor steps, not whole-document overwrites.
**Why:** real-time co-writing is hard to add later if the data model assumes a single writer. This costs little now and avoids a rewrite if sharing is ever wanted. Co-writing itself is a non-goal for v1.
*Superseded 2026-12-07: co-writing with one partner is now a goal (above).*

## Keep a copy of every change in the browser (2026-11-03)
**Decision:** every change is saved in the browser (IndexedDB) as well as to the server. Writing continues offline and syncs on reconnect. If the two copies disagree, the writer chooses which to keep.
**Why:** losing typed work is the worst thing a writing tool can do. A full offline app (PWA) was considered but would add a lot of build and test work for little extra benefit to a single writer.
*Changed 2026-12-07: when the two copies disagree, the changes are merged instead of the writer choosing one. Spike 2.S chooses how.*

## Release v0.1.0 for real use after Epic 3 (2026-11-03)
**Decision:** the first release comes once sign-in, projects, the screenplay editor, the page view and PDF export work. Backups, error alerts and an uptime check go in before it.
**Why:** real use should shape the later epics. Real scripts exist from that point, so their protection can't wait until v1.0.0.
*Changed 2026-12-07: basic Fountain import (3.7) is added before v0.1.0, so existing scripts can come in.*

## Real accounts only for the owner; everyone else uses the demo (2026-11-03)
**Decision:** sign-in is restricted to an allow-list (`ALLOWED_EMAILS`). Reviewers use a demo that needs no sign-up.
**Why:** it's a personal tool. Open sign-up would need a privacy policy, terms, account deletion, abuse limits and a plan for staying inside free-tier limits. That would be its own epic if it's ever wanted.
*Changed 2026-12-07: the owner's writing partner is on the allow-list too, as their co-writer.*

## No analytics at launch (2026-11-03)
**Decision:** no analytics or tracking.
**Why:** it isn't needed for a personal tool, and leaving it out means no cookie banner and nothing to disclose.

## Dark "studio" look, three panes, light and dark themes (2026-11-03)
**Decision:** the white script page sits on a dark charcoal workspace. A navigator is on the left and a details panel on the right, both collapsible, and on phones they become drawers. Light and dark themes follow the device setting. The exact visual direction is chosen from 2–3 mockups in story 0.10.
**Why:** this is a professional tool for long writing sessions. A dark surround keeps the page the focus and is easier on the eyes at night.

## Script types are data, with one shared layout engine (2026-11-03)
**Decision:** each script type is a definition (elements, margins, caps, spacing, Enter and Tab behavior, page rules), checked against a schema. The built-in formats use the same definition format as custom types.
**Why:** custom script types are a core requirement. If the built-in types used special code, custom types would always lag behind them.

## Stack: SvelteKit, TipTap, Neon, Auth.js, Vercel (2026-11-03)
**Decision:** SvelteKit + TypeScript, TipTap (open-source parts only), Neon Postgres with Drizzle, Google sign-in through Auth.js, hosted on Vercel. *Auth.js was replaced by Better Auth on 2026-12-08 (see above).*
**Why:** an editor that formats as you type does most of its work in the browser, so one language (TypeScript) from the browser to the server keeps it simpler to build and test than Sweat Equity's Flask. TipTap/ProseMirror is the proven base for structured editors. Neon, Google sign-in and Vercel reuse setup already proven on Sweat Equity. Everything has a free tier.

## Public repo under the MIT license (2026-11-03)
**Decision:** the code is public and open source under MIT.
**Why:** it's a portfolio showcase, so reviewers should be able to see the requirements, decisions, tests and CI, not just the app. MIT is the most widely recognised license. The Cold Open name isn't covered by it.

## Name: Cold Open (2026-11-03)
**Decision:** the app is called Cold Open, a TV term for the scene that plays before the opening titles.
**Why:** it's short and memorable and shows knowledge of the field. A web search found no screenwriting app with this name, and the repo name was free. Draftroom was also considered, but a student screenwriting project already uses it. Names already used by script tools (Slugline, Fade In, Highland, Beat, Scriptwright and others) were ruled out.
