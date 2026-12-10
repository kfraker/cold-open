# Product brief

## Problem
Writing a script that looks professional means following strict formatting rules. Margins, capitalisation, spacing and page breaks differ for film, TV, stage and audio. Industry tools either cost a subscription, lock scripts into their own format, or are built for production teams rather than writers. Writing with a partner usually means a paid shared tool or passing files back and forth. Writers fear losing work more than anything, and many tools only save when the connection holds.

## Who it's for
- **Primary: the owner and their writing partner,** writing seriously as a hobby in several formats, at a desk and sometimes on a phone or tablet. They write together, sometimes at the same time and sometimes apart, and sometimes without a connection.
- **Secondary: portfolio reviewers** (hiring managers, product and engineering leads) who try the demo for a minute or two and read the repo to judge how the product was planned and built.

## Goals (v1.0.0)
1. **Formatting is automatic.** Choosing an element (scene heading, action, character, dialogue, and so on) or pressing Enter or Tab gives the right layout. You never set margins by hand.
2. **Several formats, and your own.** Feature screenplay, TV (single-camera and multi-camera), stage play and audio drama are built in. You can define your own script types with their own elements and rules.
3. **Everything for a script in one project:** title page, characters and locations, notes, outline, beat board, and drafts with revision history.
4. **Your work is never lost.** Autosave, a copy kept in the browser, offline writing, and a tested backup and restore.
5. **Scripts can leave the app.** PDF in industry format, Final Draft (`.fdx`) and Fountain. Fountain and FDX can also be imported.
6. **Reviewers can try it immediately,** in a demo with no sign-up.
7. **Write together.** The owner and their writing partner edit the same script at the same time, see each other's cursors and leave comments. Each can also write offline, and their changes merge with nothing lost.

## Non-goals (v1.0.0)
- Sharing beyond one writing partner: no teams, viewers, extra roles or public links. A project has an owner and at most one co-writer.
- Public sign-up. Only the owner and their writing partner have real accounts. Public users are the long-term goal, after the owner and partner have tested it, so v1 is built to open up later without a rewrite: for example, the sign-in library already supports public sign-up ([decision log](decisions.md#sign-in-better-auth-instead-of-authjs-2026-12-08)).
- Co-writing in the demo.
- App-store mobile apps. The website works on phones instead.
- Production tools: scheduling, budgets, script breakdowns, call sheets.
- AI writing features.
- Languages other than English, and page sizes other than US Letter. A4 may come later.
- Paid tiers or monetisation.

## How success is measured
| Measure | Target | How we know |
|---|---|---|
| Real use | The owner writes and exports a complete script in Cold Open | The owner confirms; the script exists in the app |
| Format accuracy | Exported PDFs match the cited formatting guide for each type | Layout engine tests against reference pages; a manual check against the guide per type |
| Co-writing | The owner and their partner write a scene together live, and offline work on both sides merges with nothing lost | The owner confirms; two-browser tests in CI |
| No lost work | Zero incidents of lost typing | Offline, reload and crash browser tests; incident log in `docs/releasing.md` |
| Reviewer experience | A visitor reaches a formatted sample script in under 1 minute, without signing up | A timed browser test of the demo flow |
| Standards | Every standard in the project-standards checklist is met with evidence | An audit with the `project-standards` skill before v1.0.0 |
| Cost | $0 a month | Services notes in `docs/services.md` |
