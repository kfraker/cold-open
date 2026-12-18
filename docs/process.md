# How this project is run

A running record of how Cold Open was planned and built. It's the source for the project's case study.

## The approach
Cold Open is the first project planned and built to a written set of standards from the very first commit. The standards cover:
- protecting real data;
- requirements written before work starts;
- automated testing, including phone sizes and user-flow coverage;
- security, accessibility and performance checks;
- releases a person approves by hand;
- monitoring, backups, and honest public claims.

Work is done with Claude Code as the build partner. The owner acts as product owner and human in the loop. They make the product, design and scope decisions, approve each story, and merge every release to production themselves.

## Timeline

### 2026-11-03: Planning
- **The idea:** a professional script-writing website with built-in and custom script types, automatic formatting, and one project per script.
- **Questions before planning:**
  - Product: which script types and formats, what a project contains, and the export formats.
  - Accounts: who signs in and where scripts are stored.
  - Tech: the stack.
  - Repo: whether it's public, and whether there's a demo.
- **The owner sent the plan back three times** before approving it. Each time it added something:
  1. **Design.** The first draft hadn't asked about look and feel. The owner chose a dark studio look, a three-pane layout, light and dark themes, and mockups to choose from.
  2. **Naming.** Brainstormed names, then checked the shortlist for clashes with similar products. Draftroom was dropped because a student screenwriting project already uses it, and Cold Open was chosen.
  3. **What else should be settled before code?** This added:
     - scope decisions: an allow-list for sign-in, a browser copy so no work is lost, room for co-writing later, and an early first release;
     - measurable non-functional targets, including typing speed, which a page-load budget alone wouldn't catch;
     - a threat model;
     - database changes that keep rollback safe;
     - Definitions of Ready and Done;
     - a timeboxed spike for the riskiest part;
     - backups and alerts in place before the first real data, not at the end.
- **The process became a standard.** Everything that applies to any project became a 14-item "before any code" checklist, added to the owner's global standards. Every future project starts the same way.
- **Story 0.1:** public repo created under the MIT license, with the README, contribution guide, decision log and Epic 0 requirements.
- **Story 0.2:** these planning documents.
- **Story 0.3:** 60 stories for Epics 1–9 and 36 user flows, approved. The owner confirmed `coldopen.kfraker.dev` as the address, so setting it up moved from the last epic to before the first release.
- **Spike 0.S:** a throwaway prototype proved the editor approach before any real code depended on it.
  - Typing stayed well under target in all three browser engines, and the page view matched the layout engine line for line.
  - The layout engine's first unit tests caught a real pagination bug.
  - Two variants were measured and compared. One was rejected because it was slower, and one was adopted: recalculating page breaks on a typing pause.
  - The spike also showed the typing target couldn't be checked in CI as written. It now names the CI machine.
  - The owner chose go.
- **Story 0.4:** the app skeleton, built fresh rather than on the spike code.
  - Each check was shown to block a bad commit before the story was called done.
  - Three problems were found and fixed: the Vercel adapter can't build on Windows, the hook installer didn't run under Windows' command shell, and Prettier made Markdown tables unreadable in diffs.
  - Three advisories in build-time tools were accepted until their fixes are two weeks old.
- **Story 0.5:** the CI pipeline. Each check was first shown to catch a planted problem:
  - a JavaScript error, a console error, an error response, a failed request and an accessibility violation;
  - an unknown flow ID and a lost flow;
  - a GPL-licensed package;
  - a failing test, on a throwaway branch.

  Repeating the browser suite under load found two intermittent failures, and both causes were fixed rather than retried:
  - Svelte hydration removed an element a test had added;
  - the local server listened only on IPv6, while Firefox sometimes connected over IPv4.

  The code review found nine issues, and eight were fixed. Among them: the license check could pass a package that required GPL, and Firefox and WebKit report a request cancelled by navigation as a failure. Repeating the new tests found three more bugs in the tests themselves before they were committed.

- **Re-plan for co-writing (2026-12-07):** before Epic 2, the owner had the 60-plus stories checked for real-time collaboration, because they write with a partner. It was missing: the plan had made co-writing a non-goal. The owner chose to make it core: a spike to choose a document model that merges changes (2.S), members and roles in 1.4, a Writing together epic after v0.1.0, and basic Fountain import before v0.1.0. Former Epics 4–9 became 5–10.
- **Spike 2.S:** a throwaway prototype compared two ways of writing together before the editor was built on either.
  - Two writers, in separate browser profiles, edited a 150-page script with random edits, live and offline, in Chromium, Firefox and WebKit.
  - Yjs, the popular choice, failed: an open bug in its undo made copies disagree for good. ProseMirror's own collaboration kept them identical in every run.
  - Finding the cause took four experiments, each ruling one thing out, down to a single piece of text Yjs had placed impossibly.
  - The tests' own bugs were found and fixed before their results were used: words counted as lost because one was typed inside another, and a hang caused by test pages left open.
  - The owner chose the model, reworded "nothing lost" to "nothing lost silently", and chose a held-open stream on the free plans.

## Lessons
- Ask about design and naming. Don't fill them in. The first draft assumed a look, and the owner caught it.
- A page-load budget doesn't measure what matters most in an editor. Typing latency needed its own target and test.
- Repeat new tests many times under load before trusting them. Two timing bugs only showed up in parallel runs.
- Prove each check fails before trusting that it passes. The pre-commit hook was tested with a deliberate formatting error, lint error and type error.
- Artifacts on a public repo can be downloaded by any signed-in GitHub user, so backups must be encrypted before they're uploaded.
- Check the non-goals against how the owner really works. Co-writing was ruled out early, but the owner writes with a partner. It was caught before the editor existed, while changing the document model was still cheap.
