# Roadmap and requirements

Planned work as epics and stories, in dependency order. Each story is done when its acceptance criteria are met and it meets the [Definition of Done](../../CONTRIBUTING.md#definition-of-done). Finished work moves to the [changelog](../../CHANGELOG.md), and the reasoning behind big choices is in the [decision log](../decisions.md).

Sizes: **S** is about one sitting, **M** is a couple of sittings, **L** is three or more.

## Epic 0: Plan and foundation
*Status: in progress.* Everything a project needs before feature code: the planning documents, a proof of concept of the riskiest part, and the pipeline that guards every later change.

- **0.1 Repo basics** (S). *Done.*
  - The repo is public at `kfraker/cold-open` under the MIT license, with `main` and `dev` branches.
  - It has a README written for visitors that only claims what exists, a changelog, release notes, a contribution guide with Definitions of Ready and Done, a pull request template, and a decision log.
  - Text files use LF line endings, and `.env` files are ignored by Git.
- **0.2 Planning documents** (M). *Done.*
  - The repo has a product brief (problem, users, goals, non-goals, success measures), non-functional targets, an architecture and services map with free-tier limits, a threat model, release safety, risks, and a process record.
  - Each target and threat names the test or check that will prove it.
  - The owner has approved them.
- **0.3 Full requirements and user flows** (M). *Done.*
  - Epics 1–9 are broken into stories with acceptance criteria.
  - `docs/user-flows.md` lists every user flow, with the planned tests and devices for each.
  - The owner has approved them.
- **0.S Layout spike** (S–M, timeboxed, throwaway code). *Done: go ([write-up](../spikes/0S-layout.md)).*
  - A prototype shows TipTap plus a layout engine paginating a 150-page sample screenplay into correct pages.
  - Typing latency is measured. The result, a go or change-approach recommendation, is written up and decided by the owner.
- **0.4 App skeleton** (S). *Done.*
  - A SvelteKit + TypeScript (strict) app runs locally, with the Node version pinned.
  - Prettier, ESLint and `svelte-check` pass, and pre-commit hooks run them.
  - There is one unit test and one browser test.
- **0.5 CI pipeline** (M). *Done.*
  - Every push runs lint, type checks, unit tests with coverage that can't drop, and browser tests in Chromium, Firefox, WebKit and two phone sizes with axe accessibility checks.
  - It also produces a flow coverage report naming the gaps, runs a dependency license check and `npm audit`.
  - Browser tests fail on any JavaScript error or failed request.
  - A deliberately failing test turns the run red.
- **0.6 Security scanning and branch protection** (S). *Done.*
  - Dependabot, secret scanning with push protection, and CodeQL are on.
  - `main` accepts changes only through pull requests with the required checks passing, admins included. A direct push is tested and refused.
- **0.7 Previews and deploy gate** (S). *Done.*
  - Vercel builds a preview of `dev`, checked on a phone.
  - A production deploy waits for the tests to pass on `main`, proven with a deliberate failure.
  - *Status: preview checked on a phone, a deploy held on a deliberate failure, and release B (#12, `eef5960`) went live once all four checks passed (all 2026-11-09).*
- **0.8 Database sandbox** (M). *Done.*
  - Neon has `main` (production) and `dev` (sandbox) branches.
  - Drizzle migrations are tested in CI against a throwaway database.
  - Local runs and the preview show a SANDBOX badge.
  - A preview with no database setting fails instead of falling back to production.
  - Missing settings stop the app at startup with a clear message.
  - Connection strings are entered without ever being shown.
  - *Status: the migration test proven with two deliberate failures on #15; a `dev` preview with no settings failed its build; with the settings added, the redeployed preview showed the SANDBOX badge on a phone (2026-11-16). Production's `DATABASE_URL` was added on 2026-11-25 (Secret, Production only); the next release to `main` is its first build.*
- **0.9 Performance budget** (S). *Done.*
  - Lighthouse CI checks page weight, LCP and blocking time on mobile settings.
  - A typing benchmark, built from the spike's, measures keystroke-to-paint time on a 150-page script. In Chromium at full speed on the CI runner, it fails the build above 50 ms at the 95th percentile. The 4×-slower result is reported in the run summary, not enforced.
  - The CI runner's results are calibrated against the spike's numbers, and recorded.
  - Both checks fail the build when over budget, proven with a deliberate breach.
  - *Status: both checks pass locally and in CI (pull request #25). The runner is calibrated against the spike: 18 ms at full speed on both, which is about one screen frame (2026-11-26). A deliberate breach (typing limit 5 ms, `/` JavaScript limit 10 KB, on a throwaway branch) failed both checks in CI with every other browser step passing (run 46981410045, 2026-12-02). Merged to `dev` in #31 (`7edeeb3`, 2026-12-03); all checks and the `dev` deploy passed, and the preview was checked on a phone.*
- **0.10 Design direction** (M).
  - 2–3 clickable mockups of the dark studio, three-pane look, each in light and dark.
  - The owner picks one, which becomes design tokens and base components that pass WCAG 2.2 AA contrast in both themes.
  - *Status: three looks mocked up in light and dark, on sandbox-only pages, each passing the contrast test and axe (2026-12-03). The owner kept all three and added four directions: seven looks, Typewriter by default, choosable from launch (decision log, 2026-12-03). Then looks became colours only, with one shared layout, and page zoom was added to the mockup (decision log, 2026-12-03). The owner approved the shared layout in all colours, and it was merged in #35 (2026-12-03). Then the tokens and base components: the looks became the app's colour tokens (`looks.css`, generated from `looks.ts`), with shared fonts, sizes, corners and shadows (`base.css`), and four base components (Button, IconButton, Icon, ToggleGroup). The mockup is rebuilt from them. Every page now has the default look; every palette passes the contrast test; a unit test blocks colours written outside the tokens. Described in `docs/design.md`.*

## Epic 1: Accounts and projects
*Status: in progress.* Sign in, and manage the projects that hold each script, with your co-writer as a member. Flows: F01–F08, F36, F37. Story 1.4 builds the rules behind F38 and F39, proven by unit and API tests; the flows themselves are proven in 4.1, when their screens exist.

- **1.1 App shell, themes and looks** (L).
  - Every page uses the design tokens and base components from 0.10.
  - The three-pane layout's side panels collapse and expand by mouse, touch and keyboard. Their state is remembered on that device.
  - Below 768 px wide, the side panels become drawers that open over the page and close with Escape or a close button. No sideways scrolling.
  - The theme follows the device setting. A toggle overrides it, and the choice is remembered.
  - A Settings button in the top bar opens a menu with **Look** (the seven looks, each with its name and swatches of its own colours) and **Theme** (System, Light, Dark). Choosing one changes the whole app at once, with no reload.
  - The menu works by mouse, touch and keyboard (arrow keys move between the choices, choosing each as they go; Escape closes the menu and returns focus to its button), and screen readers announce the chosen look and theme.
  - Until sign-in exists (1.2), the look and theme are remembered on this device. Opening the app again shows them before the first paint, with no flash of Typewriter.
  - Each of the seven looks passes axe on the shell in both themes.
  - Local and the preview show the SANDBOX badge.
  - Checked on desktop and both phone sizes, in both themes, with visual snapshots.
  - *Status: merged to `dev` in #38 (2026-12-07); waiting for the owner's check on the preview. The shell and Settings menu are in `src/lib/shell/`, and the mockup is rebuilt on them. Real app pages arrive with the project list (1.5) and the editor (Epic 2).*
- **1.2 Sign in with Google, allow-list only** (M).
  - A Google OAuth client is registered for local, the `dev` preview and live.
  - `ALLOWED_EMAILS` holds the owner and their writing partner. It's set in Vercel and the local `.env`, never in Git.
  - Signing in with an email on `ALLOWED_EMAILS` opens the project list. Signing in with any other email shows "This account doesn't have access" and creates no account.
  - If `ALLOWED_EMAILS` is missing or empty, nobody can sign in.
  - Visiting any app page while signed out goes to the sign-in page, then back to that page after signing in.
  - Signing out ends the session on the server and returns to the sign-in page.
  - Session cookies are `Secure`, `HttpOnly` and `SameSite=Lax`.
  - CI signs in through a fake Google that stands in for Google's sign-in page and token exchange, so the rest of the real sign-in runs end to end; a real Google sign-in is checked by hand on the preview. *(Was "CI uses a test session"; changed 2026-12-08, because the fake proves more.)*
  - *Status: merged to `dev` in #41, with Better Auth in place of Auth.js ([decision log](../decisions.md#sign-in-better-auth-instead-of-authjs-2026-12-08)). The owner signed in with Google and signed out on the `dev` preview (2026-12-10); the title page's margins were fixed for wide screens after that check, and the title and button centred on the page at the owner's choice (2026-12-11). Still to do: the writing partner's email on the allow-list, and live's own OAuth client and settings, which come with the first release that includes sign-in.*
- **1.3 Your look follows your account** (M).
  - The first time an allowed writer signs in, a welcome screen asks them to choose a look. It shows the seven looks as cards, each drawn in its own colours, with Typewriter chosen. "Continue" saves the choice; it can be changed later from Settings.
  - The welcome appears only once per account, not again on a new device or after signing out.
  - When signed in, the look is saved to the account, so it's the same on every device. The theme stays per device, because it follows each device's light or dark setting.
  - Signed out (the sign-in page) and in the demo, the look is still remembered on the device, as in 1.1.
  - The account's look is applied on the server, so pages arrive in the right colours with no flash.
  - A database migration adds the look to the user record, following the expand/contract policy. An unknown saved look falls back to Typewriter.
  - *Status: merged to `dev` in #45 and checked by the owner on the preview (2026-12-11). The owner chose the design: mini-scene cards, live preview, "Welcome to Cold Open", and its own page (2026-12-11). Follow-ups from the owner's check: the live preview mostly changes the background, so a look's highlight colour is hard to see outside its card; and an eighth look would even up the rows of cards.*
- **1.4 Project members, roles and access** (M).
  - A project has one **owner** and at most one **co-writer**, recorded in `project_members`. A migration adds the co-writer role, following the expand/contract policy.
  - A co-writer can do everything with a project's contents: write, comment, export, save drafts and restore versions. Only the owner can add or remove the co-writer, duplicate the project, and delete or restore it. (Duplicating is owner-only so a co-writer can't keep a full copy on the server after being removed.)
  - Every project query goes through one module that checks the signed-in user's membership and role. A test fails if any route reads project tables directly.
  - Only someone on the allow-list who has signed in at least once can be made a co-writer; otherwise the owner is told to ask them to sign in first. A second co-writer is refused, by the access layer and by a database constraint, so two requests at the same moment can't both succeed (tested). (The screens for adding and removing a co-writer come in 4.1; this story builds the rules, tested with a co-writer set up by the tests.)
  - As a signed-in user who isn't a member, every page, API and export URL for someone else's project returns "not found," the same as a project that doesn't exist (threat T1). As a co-writer, owner-only actions are refused.
  - Removing a member ends their access from their next request.
  - *Status: merged to `dev` in #46 (2026-12-11); nothing visible to check on the preview. Pages, API and export URLs don't exist yet, so T1's "not found" is tested on the access module; each project page adds its own browser test as it arrives.*
- **1.5 Project list** (M).
  - Shows each project's title, script type, page count and when it was last edited, newest first.
  - Projects shared with you appear too, marked with the owner's name.
  - With no projects, it shows a short welcome and a "New project" button.
  - Works by keyboard and on phone sizes.
  - *Status: merged to `dev` in #47 (2026-12-12). Cards open a placeholder project page until the editor (Epic 2).*
- **1.6 Create a project** (S).
  - "New project" asks for a title and a script type, offering only the types available so far. It then opens the new project. *(Was "opens the editor on an empty script whose first element is the type's starting element"; moved to 2.1 on 2026-12-14, because the editor and the script's stored form don't exist until Epic 2.)*
  - A blank title is refused with a message beside the field.
  - The creator becomes the project's owner in `project_members`.
  - *Status: merged to `dev` in #50 (2026-12-16). The new project opens on the placeholder project page until the editor (Epic 2). The owner chose a page of its own for the form, the script types as cards with the first chosen, and an empty title field with the cursor in it.*
- **1.7 Rename and duplicate** (S).
  - A project can be renamed from the list or its project page. *(Was "the list or the editor"; renaming from the editor moved to 2.2 on 2026-12-16, because the editor doesn't exist until Epic 2.)*
  - Duplicating one copies what the project has (not its revisions or comments) into a new project called "<title> (copy)". Only the owner can duplicate a project (1.4). The owner owns the copy, and the co-writer isn't added to it. *(Was "copies its script, title page, notes and cards"; on 2026-12-16 each of those moved to the story that adds it (2.6, 6.1, 6.5 and 6.6), since none exists yet. A copy keeps the title, script type and page count.)*
  - *Status: merged to `dev` in #52 (2026-12-16). The owner chose a More menu on each card holding Rename and Duplicate, a small dialog for renaming, and staying on the list after duplicating, with a message saying the copy was made.*
- **1.8 Delete, with a 30-day trash** (S).
  - Only the owner can delete a project. Deleting asks for confirmation, then moves the project to Recently deleted, where the owner can restore it for 30 days. The co-writer loses access while it's deleted.
  - After 30 days, the daily cleanup job removes it permanently. *(Added 2026-12-16: the cleanup itself is built and tested here, and from day 30 the project can't be restored or seen even before it runs. The scheduled job that runs it each day is 9.4's.)*
  - A deleted project's URLs return "not found."
  - *Status: merged to `dev` in #53 (2026-12-17), and migration 0006 applied to the sandbox. The owner chose Delete at the end of each card's More menu and beside Rename on the project page, in a warning red added to every look; a small dialog to confirm, with Cancel ready; a message with Undo after deleting; and Recently deleted as a page of its own, linked below the project list, with Restore only (nothing removed early).*

## Epic 2: Editor core (feature screenplay)
*Status: in progress. 2.1 to 2.8 are merged, spike 2.S is done (ProseMirror's own collaboration, 2026-12-18), asking before leaving unsaved changes is merged (2026-12-21), and 2.9 is in review.* Write a screenplay with formatting applied as you type, saved in a form that merges changes from two writers or two devices. Flows: F09–F16, F44, F45, F49.

- **2.S Co-editing spike** (M, timeboxed to 3 sittings, throwaway code). Chooses the document model for writing together and for merging offline changes, before the editor is built on it.
  - Compares ProseMirror's own collaboration (the server puts everyone's steps in order, and each browser adjusts its own to fit) with Yjs (copies that can always be merged; used by TipTap's free Collaboration extension). Only free, open-source parts, with their licences checked.
  - Two browsers edit the same 150-page script at once. To pass: both copies always end up identical; a change appears in the other browser within 1 second at the 95th percentile; typing still meets the 50 ms target while changes arrive; page breaks still match the layout engine.
  - Both browsers write offline for at least 30 minutes, including in the same paragraph, then reconnect. Everything merges, nothing is lost, and no "which copy" dialog is needed.
  - Undo in one browser undoes only that browser's changes.
  - Bold, italic and underline (2.11) are included: both writers styling and typing in the same line merge correctly.
  - The model records which writer made each change, so a compare can show it (7.3).
  - The live connection must fit the free plans already in use (Vercel Hobby and Neon Free), measured for two writers. If it can't, the write-up sets out the options and the owner decides: a new free service, or near-live syncing every few seconds (open item).
  - A write-up in `docs/spikes/` with a go/change decision by the owner, recorded in the decision log. The chosen model shapes 2.6, 2.7 and the data model.
  - *Status: done (2026-12-18). [Write-up](../spikes/2S-co-editing.md); code on the unmerged `spike/collab` branch. Owner's decision: change. ProseMirror's own collaboration (Yjs's copies disagreed for good in 5 of 13 runs, from an open bug in its undo); "nothing lost" becomes "nothing lost silently"; a held-open stream on the free plans while both writers have the script open, for about 10 hours a month. The timings were measured locally, not on Vercel; 4.2 measures them on the preview.*

- **2.1 Screenplay type definition** (M).
  - The feature screenplay is defined in the script-type format from the [decision log](../decisions.md): scene heading, action, character, parenthetical, dialogue, transition, shot and general. Each element has its margins, caps, spacing and alignment.
  - It also has a forced page break and centred text, which Fountain scripts use (3.7).
  - Its source formatting guide is cited in the definition.
  - The definition passes the schema check, and a broken definition fails with a clear error.
  - The definition names its starting element (a scene heading). *(Was also "a new project (1.6) opens in the editor on an empty script whose first element is that one", moved here from 1.6 on 2026-12-14; moved on to 2.2 on 2026-12-17, the first story with an editor.)*
  - *Status: merged to `dev` in #54 (2026-12-18). The owner chose to build it before spike 2.S, which it doesn't depend on, and Screenplay.com's "Basic Screenplay Format" as the guide. The definition is `src/lib/script-types/feature.json`, checked by `src/lib/script-type-schema.ts`.*
- **2.2 Element nodes in the editor** (M).
  - Each paragraph is one element and shows that element's margins, caps and spacing.
  - The current element's name shows in the toolbar and the details panel.
  - Pasting from other apps keeps only the text, plus bold, italic and underline (2.11), read from the pasted HTML through an allow-list; nothing else from it is kept (threat T3, with hostile styled-paste tests). The pasted text becomes action, or dialogue if the cursor is in dialogue (threat T3).
  - The browser's own spell check works in the editor, tested by checking that it's switched on.
  - The project can be renamed from the editor, with the same dialog as the project list (1.7). *(Moved from 1.7 on 2026-12-16.)*
  - A new project (1.6) opens in the editor on an empty script whose first element is the type's starting element (a scene heading for a feature screenplay). *(Moved from 2.1 on 2026-12-17.)*
  - *Status: merged (#58, 2026-12-19). The owner chose "Not saved yet" in the top bar until 2.6, Rename and Delete in a ⋯ project menu beside the title, the element as a plain label until 2.4's picker, and no navigator until it has something to list (decision log). Pasted text joins the element the cursor is in, and the lines after it become action or dialogue.*
- **2.3 Enter and Tab move between elements** (M).
  - Enter and Tab follow the type definition. For example: Enter after a scene heading gives action, Enter after a character gives dialogue, and Tab on an empty action line gives a character.
  - Every rule in the definition is covered by a test generated from the definition itself.
  - Pressing Enter on an empty element cycles to the next sensible element, and Backspace at the start of an empty element removes it.
  - *Status: merged (#60, 2026-12-20). The owner chose (2026-12-19) the rules most screenwriting apps share for Enter, Tab on an empty line (with Tab at the end of a speech starting a parenthetical), Enter on an empty line going back to the flow, and Escape then Tab to leave the script (decision log). Since phones have no Tab key, F09 is tested on phones with their toolbar in 2.9. The typing benchmark now types into the real editor.*
- **2.4 Change an element directly** (S).
  - Keyboard shortcuts (`Ctrl`/`⌘` + 1–8) and a toolbar menu change the current element type.
  - A shortcut cheat sheet opens from the help menu and with `?`.
  - *Status: merged (PR #63). The owner chose (2026-12-20) Ctrl/⌘ + 1–8 while typing in the script, an "Element: Dialogue ▾" button with a list showing each shortcut, a new Help menu beside Settings (hidden on phones), and `?` outside the script with Ctrl/⌘ + `/` anywhere (decision log). The numbers follow the type's order of elements. F10 is tested on desktops; the phone picker comes in 2.9.*
- **2.5 Auto-complete** (M).
  - In a character element, names already in the script are suggested, and after a name, the extensions (V.O.), (O.S.) and (CONT'D). An extension is stored as part of the character element, not as typed text (see 3.1 for (CONT'D)).
  - In a scene heading, `INT.`, `EXT.` and `INT./EXT.`, known locations and times of day (`DAY`, `NIGHT`, and so on) are suggested.
  - Suggestions are a proper listbox: arrow keys move, Enter or Tab accepts, Escape closes, and screen readers announce them.
- **2.6 Autosave and save status** (M).
  - Leaving the script asks first while any change isn't confirmed by the server, as it has since 2026-12-20 for any change at all (decision log). So a confirmed save becomes the editor's new "unchanged" point, and the page's guard is reset if it ever opens another project without being rebuilt (code review, 2026-12-21). *(Added 2026-12-20.)*
  - Changes are saved about 1 second after typing pauses, as ProseMirror steps (spike 2.S), each with the writer who made it.
  - Every save request has a time limit, and a stalled request is retried, so a lost answer never leaves changes unsent (spike 2.S).
  - The server folds older steps into a saved copy regularly, keeping who wrote what, so the stored list stays small (spike 2.S: about 3 MB an hour of heavy typing otherwise).
  - The status reads "Saved," "Saving…" or "Offline – saved on this device," and screen readers announce it politely.
  - A failed save retries with back-off, and the status never says "Saved" until the server has confirmed it.
  - If the sign-in expires while writing, changes stay on the device and the writer is asked to sign in again. The device copy survives the Google sign-in redirect, the writer comes back to the same place in the script, and the changes then sync. Tested with a session that expires mid-edit.
  - They sync only if the account still has access to the project. If the writer was removed or taken off the allow-list meanwhile, nothing is sent, and the device copy is handled as for a removed co-writer (threat T14).
  - Duplicating a project (1.7) copies its saved script. *(Moved from 1.7 on 2026-12-16.)*
  - *Status: merged (PR #68, 2026-12-22). The owner chose (2026-12-22) the status as words only, a dialog when the sign-in ends, saving before leaving and asking only if that fails or takes over 3 seconds, and starting the device copy here: changes are kept on the device while they can't be sent, and 2.7 keeps every change there (decision log). New flow F48 covers the sign-in ending.*
- **2.7 Browser copy, offline writing and recovery** (M).
  - Every change is written to IndexedDB before it's sent.
  - With the network cut, writing continues, and the changes sync when it's back.
  - Reloading or crashing the tab, then reopening the project, shows every change, online or offline.
  - If the browser copy and the server copy have both changed, for example after another tab or device was used, the changes are merged with no dialog and nothing lost silently: anything the merge has to drop, because it was in text deleted in the other copy, is listed for the writer, who can restore it from the snapshot (decision log, 2026-12-18). Before merging changes made offline, the server copy is saved as a snapshot, so the merge can be undone. The `revisions` table starts here; automatic snapshots come in 7.1 and restoring in 7.4.
  - Browser tests cover going offline, reloading, a crashed tab, reconnecting, and merging changes made in two places.
  - *Status: merged (PR #70, 2026-12-23). The owner chose (2026-12-22) to list text a merge couldn't keep in a notice above the script, each piece with a Copy button, and to move opening the app with no connection to a new story, 2.13: "online or offline" above means changes made either way survive a reload or crash, and show once the app opens (decision log).*
- **2.8 Undo and redo** (S).
  - Undo and redo work by shortcut and toolbar, including for element changes and auto-completed text.
  - Undo only undoes your own changes, never changes that arrived from another tab, device or your co-writer. Undoing your own change can also remove anything typed inside it since (spike 2.S, decision log 2026-12-18; corrected 2026-12-23 from "also removes": words typed between letters you typed stay); the help says so.
  - *Status: merged (PR #71, 2026-12-23). The owner chose (2026-12-23) arrow icons in the top bar, greyed out with nothing to undo or redo; one undo per burst of typing, with a new line, element change, chosen suggestion or paste on its own; and no buttons on phones until their toolbar (2.9), as they cut the title short. Phones use their own undo meanwhile.* *(2.9: they're in the phone toolbar now.)*
- **2.9 Writing on phones** (M).
  - On phone sizes, a toolbar above the keyboard offers an element picker and "next element" in place of Tab.
  - The cursor stays visible above the on-screen keyboard.
  - Tested on both phone sizes, and checked by hand on a real phone on the preview.
  - *Status: merged (PR #72, 2026-12-24). The owner chose (2026-12-23) a compact element list opening above the toolbar, a Next button that does what Tab does and names what it gives ("→ Character"), greyed out where Tab would do nothing, and a toolbar always on the script page on phones, with Undo and Redo (decision log). F09, F10 and F12 are now tested on phones, and F11 makes its character line there. The browser tests make the keyboard as Safari does; the real phone check on the preview is the owner's.*
- **2.10 Editor accessibility** (S).
  - The editor is a labelled multi-line text box.
  - Moving into an element announces its type ("Character," "Dialogue").
  - All editor features work by keyboard alone, and axe passes in the editor's states (empty, writing, suggestions open, dialogs open).
  - NVDA spot check by hand.
  - *Status: merged (PR #73, 2026-12-24). The owner chose (2026-12-24) to say just the type ("Dialogue") on every new line, by arrows, Enter, Backspace or a click, and whenever the line's element changes, and to skip the NVDA check for now, recorded as a gap to close before v0.1.0 (decision log). The editor was already a labelled multi-line text box. A new desktop browser test writes and changes elements by keyboard alone, with axe on the empty script, while writing, with the picker open and with the shortcuts open; suggestions and the leave dialog were already checked.*
- **2.11 Bold, italic and underline** (S).
  - `Ctrl`/`⌘` + B, I and U, toolbar buttons, and buttons in the phone toolbar (2.9) style the selected text, or the text typed next. *(On the phone toolbar, found to be a menu of three toggles, not three more buttons: measured, they'd have made it wider than the narrowest phone. Changed 2026-12-24, decision log.)*
  - Any element can be styled. A style never runs past the end of its element.
  - These are the only text styles: no fonts, sizes, colours or strikethrough, so every script keeps the standard format (decision log, 2026-12-07).
  - Screen readers announce the styles, and axe passes with styled text.
  - Undo and redo work on styles like any other change.
  - *Status: in review (2026-12-24). The owner chose (2026-12-24) a Text style menu on the phone toolbar instead of three more buttons, closing after a choice like the element picker; the Next button's reserved width there narrows from 8.5rem to 7rem to make room, so "Parenthetical" ellipsizes rather than always fitting. Screen readers hear the styles through the native `<strong>`, `<em>` and `<u>` tags the marks render as; no separate announcement was added. The NVDA gap from 2.10 still applies.*
- **2.12 Find and replace** (S).
  - `Ctrl`/`⌘` + F, a toolbar button and a button in the phone toolbar (2.9) open find. A Replace button in the find bar, and `Ctrl` + H on Windows and Linux, add replace. (`⌘` + H isn't used: on a Mac it hides the browser.) Matches are highlighted, with a count ("3 of 12"), and next and previous move between them.
  - Options: match case and whole words.
  - Replace changes the current match; Replace all changes every match and is undone in one step. It merges correctly with the co-writer's typing.
  - Works by keyboard and screen reader, and on phone sizes.
- **2.13 Opening scripts with no connection** (M). *(Added 2026-12-22, from 2.7: owner's choice.)*
  - With no connection, the app still opens, from files it keeps on the device, and so do the scripts this device has opened before, from their device copies, kept after every save as well as while changes are unsent.
  - Writing goes on as in 2.7, and syncs when the connection is back. Pages that need the server, such as the project list's other projects, say they're offline rather than showing the browser's error.
  - The app's own files kept on the device are replaced with each release, and an old version never runs against a newer server's data.
  - Tested offline on desktop and phone sizes: a reload, a fresh visit, and writing, then reconnecting. New flow F49.

## Epic 3: Layout engine, page view and screenplay PDF
*Status: planned.* What you see is what prints, and existing scripts can come in. Flows: F17, F18, F31. Ends with **v0.1.0, first real use**.

- **3.1 Layout engine** (M).
  - A pure TypeScript function turns a script and its type definition into pages of lines. It uses a fixed grid: 12pt Courier Prime, 10 characters per inch, 6 lines per inch, US Letter, and the type's margins.
  - It follows these rules from the cited guide:
    - a scene heading isn't left alone at the bottom of a page;
    - a character name stays with its dialogue;
    - dialogue that splits across pages breaks at a sentence where possible, with (MORE) at the bottom and "NAME (CONT'D)" at the top;
    - transitions don't start a page if avoidable;
    - a forced page break (2.1) starts a new page.
  - When the same character speaks again after only action, their name gets "(CONT'D)" automatically. It's on by default and can be turned off per project.
  - A (CONT'D) chosen from auto-complete (2.5) or found in an imported file is stored as the character's extension, never as text. With automatic (CONT'D) on, it's shown only where the rule above puts it; with it off, a chosen one is kept. (CONT'D) is never printed twice.
  - Reference scripts written for the project have expected page breaks, checked by unit tests.
- **3.2 Page view** (M).
  - The editor shows page edges and page numbers (top right, from page 2), matching the layout engine exactly.
  - Bold, italic and underline show as written. They don't move page breaks, because every character on the grid has the same width.
  - Page breaks are recalculated about 150 ms after typing pauses, and move along with the text in between. After an incoming change that re-based local typing, they're recalculated straight away (spike 2.S).
  - Every break, including one that splits a speech, spans the full page width.
  - Arrow keys, selection and copying work across page breaks. Copied text never includes (MORE), the (CONT'D) added at a page break, or page numbers.
  - Writing in page view still meets the typing target.
  - On phone sizes the page view scales to fit, or a reflowed draft view is offered.
  - Zoom from the top bar, in steps from 50% to 200%, plus Fit width, as in the 0.10 mockup. The size shown is the real one on screen, and the choice is remembered on that device.
- **3.3 Dual dialogue** (S).
  - Two consecutive speeches can be marked as dual dialogue. They show side by side in the page view and the PDF.
- **3.4 Scene numbers** (S).
  - Scene numbers can be turned on per project. They show in both margins, in the page view and the PDF.
- **3.5 Screenplay PDF export** (M).
  - Export makes the PDF in the browser.
  - It has embedded Courier Prime (regular, bold, italic and bold italic) and selectable text, and it's named after the project.
  - Bold, italic and underline print as written.
  - It has the same page count and page breaks as the page view (tested by comparing the layout engine's output with the PDF's text per page).
  - It works offline.
- **3.6 Large scripts** (S).
  - A generated 300-page script opens, scrolls, accepts typing within the target, paginates and exports in CI.
- **3.7 Basic Fountain import** (M).
  - A `.fountain` screenplay becomes a new project owned by the person importing it. Its title becomes the project title, and its other title-page fields are kept for the title page (6.1).
  - Bold, italic and underline, forced page breaks and centred text are kept.
  - A (CONT'D) after a character's name is kept as its extension (3.1).
  - Fountain notes (`[[ ]]`), commented-out text (`/* */`), sections (`#`) and synopses (`=`) never become printed script. They're left out, and listed with their text in the import summary, which can be copied. (From 8.3, notes, sections and synopses are kept as notes.)
  - Anything else unrecognised becomes action, and a summary lists what was changed.
  - Files over the size limit are refused with a message.
  - Hostile files are tested, and text never becomes HTML (threat T3).
  - Other script types come with them in Epic 5, and FDX import in Epic 8.
- **3.8 Safety net before real data** (M).
  - Sentry reports errors from the browser and the server, with script text scrubbed (threat T7). A test error reaches the owner.
  - UptimeRobot checks the live site every 5 minutes, and a test outage reaches the owner.
  - The daily encrypted backup runs (threat T10).
  - A restore drill is done and timed, with the result recorded in [releasing.md](../releasing.md).
  - `coldopen.kfraker.dev` points at the live site over HTTPS, through a DNS record on kfraker.dev, and it's the address registered with Google OAuth.
- **3.9 Release v0.1.0** (S).
  - A release pull request with the changelog, release notes and version goes from `dev` to `main`. The owner merges it.
  - The tag and GitHub Release are created, and the owner signs in and writes on the live site.

## Epic 4: Writing together
*Status: planned. Depends on spike 2.S.* Write with your partner, at the same time or apart, with nothing lost. A project has one owner and at most one co-writer (decision log, 2026-12-07). Every flow here is tested with two browsers at once, one per writer. Flows: F38–F43.

- **4.1 Add and remove your co-writer** (S).
  - From a project, the owner adds their co-writer by email. Only an email on the allow-list can be added, and only one co-writer per project.
  - The project appears in the co-writer's list straight away, marked with the owner's name. No email is sent.
  - The owner can remove the co-writer, and the co-writer can leave. Either way, an open editor shows a message and closes the project, and the copy in that browser is deleted.
- **4.2 Write at the same time** (L).
  - Two writers in the same script see each other's changes within 1 second at the 95th percentile on a normal connection, measured on the `dev` preview.
  - Changes travel over a held-open stream (Server-Sent Events) from a Vercel Function, open only while both writers have the script open, which checks the database for new steps a few times a second. It reconnects before Vercel's 5-minute limit, and there's one stream per open script (spike 2.S).
  - Typing still meets the 50 ms target while changes arrive, and page breaks update for both. The typing benchmark adds a run with changes arriving.
  - Large changes, such as pasting or deleting many lines, merge correctly with the other writer's typing.
  - If the connection drops, writing carries on as offline writing (2.7), and the save status says so.
  - Tested with two browsers at once on desktop and phone sizes.
- **4.3 See who's here** (M).
  - When both writers are in the same project, each sees the other's name and where their cursor and selection are. The cursor carries a name label, so colour is never the only sign.
  - Screen readers politely announce when the co-writer joins or leaves.
  - Showing cursors doesn't change the layout or slow typing below the target.
- **4.4 Comments** (M).
  - Select text and add a comment. Comments can be replied to, resolved and reopened, and show who wrote them and when.
  - A comment stays attached to its text as the script changes. If that text is deleted, the comment is kept and marked as on deleted text.
  - Comments are listed in the details panel, with a marker on ones added since you last opened the list, on any device.
  - Comments are plain text (threat T3) and never appear in a PDF or an export.
  - Work by keyboard and with screen readers.
- **4.5 Write apart, merge later** (M).
  - Both writers write offline, for hours if need be, then reconnect. Everything merges with nothing lost silently (as in 2.7), including changes to the same paragraph and comments made offline.
  - As in 2.7, the server copy is saved as a snapshot before offline changes are merged.
  - Tested with reloads, a crashed tab and a long time offline on each side.
- **4.6 Co-writing safety and load check** (S).
  - `/security-review` of membership, roles and the live connection. Findings are fixed, or logged in the decision log with a reason.
  - Two writers on a 300-page script stay within the speed targets, and the measured use for a month of writing fits the free-tier budget in [services.md](../services.md).

## Epic 5: Script type system
*Status: planned.* Write in every format, including your own. Flows: F19–F21.

- **5.1 TV single-camera** (M).
  - Adds teaser or cold open, act headings and end-of-act lines. Each act starts on a new page.
  - It's defined, tested and has a cited guide, like the screenplay.
  - The script type format says which elements text pasted from another app becomes, in place of the `action` and `dialogue` ids the editor looks for now (decision log, 2026-12-19); every built-in type sets it.
- **5.2 TV multi-camera** (M). *May move to just after v1.0.0 (open item).*
  - Adds caps action, double-spaced dialogue, scene letters, act and scene headings on new pages, and entrances and exits underlined.
- **5.3 Stage play** (M).
  - Adds act and scene headings, centred character cues, indented stage directions in parentheses, and a cast list on the title page.
- **5.4 Audio drama** (M).
  - Adds `SFX:` and `MUSIC:` cues, and character cues with numbered speeches or cues.
- **5.5 Create a custom type** (M).
  - A new type starts as a copy of a built-in type or blank.
  - Each element's name, margins, caps, spacing, alignment and its Enter and Tab rules can be edited, with a live preview.
  - Invalid settings, such as margins that leave no room on the page or Enter rules pointing to an element that doesn't exist, are refused with a message beside the setting.
- **5.6 Use and manage custom types** (S).
  - Custom types appear when creating a project.
  - Editing a type updates every project that uses it.
  - A type in use can't be deleted. The message lists the projects using it.
- **5.7 Change a project's script type** (S).
  - Elements are mapped to the new type by name, or to the closest element. The writer sees the mapping and confirms it before anything changes.
  - A revision is saved first.

## Epic 6: Project contents
*Status: planned.* Everything about the script, in one project, shared with your co-writer. Every feature here syncs between writers as in Epic 4: changes appear for both, and changes made at the same time merge. Flows: F22–F27.

- **6.1 Title page** (S).
  - Fields: title, credit, author(s), source, contact, draft date and notes. Each is formatted per the script type.
  - The title page appears in the PDF and can be turned off.
  - Duplicating a project (1.7) copies its title page. *(Moved from 1.7 on 2026-12-16.)*
- **6.2 Characters** (M).
  - The navigator lists every character found in the script, with their number of scenes and first appearance. Selecting one shows their scenes and notes.
  - Renaming a character updates every character element, with its extensions, with a preview of the number of changes, and it can be undone. It merges correctly with the co-writer's typing.
- **6.3 Locations** (S).
  - Lists every location found in scene headings, with their scenes and notes.
- **6.4 Scene outline** (M).
  - The navigator lists scenes from the scene headings, with page numbers. Selecting a scene jumps to it.
  - Scenes can be reordered by drag, or by keyboard ("move up" and "move down"), which moves the scene's content in the script, and it can be undone. A reorder merges correctly with the co-writer's typing in that scene.
- **6.5 Notes** (S).
  - Project notes, and notes attached to a scene, which show in the details panel when the cursor is in that scene.
  - Notes are never printed.
  - Duplicating a project (1.7) copies its notes. *(Moved from 1.7 on 2026-12-16.)*
- **6.6 Beat board** (M).
  - Index cards with a title, text, colour and an optional linked scene, arranged freely on a board.
  - Cards can be moved by mouse, touch and keyboard. Colour is never the only way to tell cards apart.
  - When both writers move cards at once, both see the same board and no card is lost.
  - Duplicating a project (1.7) copies its cards. *(Moved from 1.7 on 2026-12-16.)*
  - On phones the board shows as an ordered list.

## Epic 7: Drafts and revisions
*Status: planned.* Go back to any earlier version. Flows: F28–F30.

- **7.1 Automatic snapshots** (M).
  - While writing, a compressed snapshot is saved every 10 minutes and when the project is closed.
  - They're thinned out over time: all of them for a day, then one per day for 30 days, then one per week.
  - Named drafts are never thinned. Tested with fake clocks.
- **7.2 Named drafts** (S).
  - "Save draft" stores a named snapshot ("Second draft," "Notes from the table read") with its date. They're listed in the details panel.
- **7.3 Compare two versions** (M).
  - Any two versions can be compared element by element, showing which writer made each change.
  - Additions and removals are marked by text styles and labels as well as colour, so the difference is clear without colour and to screen readers.
- **7.4 Restore** (S).
  - Restoring a version first saves the current script as a snapshot, so a restore can always be undone.
  - The co-writer's open editor moves to the restored version, with a message saying who restored it.
- **7.5 Storage check** (S).
  - A test confirms a 120-page script with a year of simulated revisions stays within the storage budget in [services.md](../services.md).

## Epic 8: Import and export
*Status: planned.* Scripts come in and go out in standard formats. Flows: F18, F31–F34, F46.

- **8.1 PDF for every script type** (S).
  - Each built-in type and a sample custom type export to PDF, with page breaks matching the page view.
- **8.2 Fountain export** (S).
  - Exports to the [Fountain](https://fountain.io/) syntax, including the title page, bold, italic, underline, forced page breaks and centred text, and opens in other Fountain apps.
- **8.3 Fountain import for every type** (M).
  - Extends 3.7: a `.fountain` file in any built-in type becomes a new project with its title page and elements. Anything unrecognised becomes action and is reported.
  - Fountain notes become notes on their scene (6.5), and sections and synopses become project notes. Commented-out text is still only listed in the summary.
  - Files over the size limit are refused.
  - Hostile files are tested, and text never becomes HTML (threat T3).
- **8.4 FDX export** (M).
  - Exports to Final Draft's `.fdx` with elements, title page and text styles. It opens in Final Draft's free trial or a free FDX reader, with any gaps listed as known limitations.
- **8.5 FDX import** (M).
  - An `.fdx` file becomes a new project, keeping bold, italic and underline. Other styles are dropped and listed in a summary.
  - XML entity tricks and oversized files are refused (threat T4).
- **8.6 Round-trip tests** (S).
  - Importing then exporting the sample scripts gives back the same text, elements and text styles, for Fountain and FDX. Fountain's commented-out text, notes, sections and synopses are outside the round trip (3.7, 8.3), so the samples check them separately.
- **8.7 Download all my scripts** (S).
  - One button on the project list downloads a zip of every project the writer can open, each as Fountain and PDF, named after the project. This includes projects shared with a co-writer, who can already export each one (1.4); the limit in threat T14 applies.
  - In the demo, it downloads only that demo workspace's projects.
  - It's made in the browser and works for the largest allowed script (3.6). Trashed projects aren't included.
  - Desktop and phone sizes.

## Epic 9: Demo mode
*Status: planned.* Anyone can try Cold Open in under a minute, without signing up. Flow: F35.

- **9.1 Separate demo database** (M).
  - The demo uses its own Neon database with no connection to real accounts.
  - A demo session can't reach any real-account URL or data (tested).
- **9.2 "Try it"** (M).
  - The sign-in page has a "Try it – no sign-up" button. It creates a temporary workspace with sample projects in each built-in type and opens one.
  - A banner says it's a demo and that work is deleted after 24 hours.
  - The demo has no co-writing (owner's decision, 2026-12-07).
  - A timed browser test shows a formatted sample script in under 1 minute from landing on the site, on desktop and phone.
- **9.3 Demo limits** (S).
  - Caps on script size, number of projects and request rate. Each limit shows a clear message and has a test (threat T6).
- **9.4 Daily cleanup** (S).
  - A scheduled job, at most once a day, deletes demo workspaces older than 24 hours and permanently removes trash older than 30 days (`removeExpiredTrash()`, built in 1.8). It reports what it removed.
- **9.5 Security review** (S).
  - `/security-review` runs before the demo goes public. Findings are fixed, or logged in the decision log with a reason.

## Epic 10: Production readiness and v1.0.0
*Status: planned.*

- **10.1 Alerts and rollback tested** (S).
  - A test error, a test outage and a failed backup each reach the owner.
  - A Vercel Instant Rollback is done and undone, with the steps checked in [releasing.md](../releasing.md).
- **10.2 Second restore drill** (S).
  - Timed against the 1-hour target and recorded.
- **10.3 Standards audit** (S).
  - A `project-standards` audit finds every standard met or N/A, with evidence. Any gaps are fixed first.
- **10.4 README for reviewers** (S).
  - Screenshots in light and dark, on desktop and phone; the live and demo links; how it's built and tested, with real numbers; and what's next. Every claim is backed by the repo.
- **10.5 Release v1.0.0** (S).
  - Release pull request merged by the owner, then the tag and GitHub Release.
- **10.6 Case study** (S).
  - A Cold Open project page on kfraker.dev, written from [process.md](../process.md) at product-owner level. This is done in the kfraker.dev repo, under its own process.

## Later (not scheduled)
- **Production revisions:** coloured revision pages, revision marks (asterisks) and locked pages. These are for scripts in production, a non-goal for v1 (decision log, 2026-12-07).
- **Focus mode,** hiding everything but the page.
- **Script statistics:** word, scene and character counts, and an estimated running time.
- ~~**Choose a look.**~~ Moved before launch: writers can choose any of the seven looks from v0.1.0 (decision log, 2026-12-03). Now in stories 1.1 and 1.3.
