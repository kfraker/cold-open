# Cold Open

A professional script-writing web app. Write feature screenplays, TV scripts, stage plays and audio dramas, and the formatting is applied for you as you type. Each script lives in its own project, with its title page, characters and locations, notes, outline, beat board and revision history. Scripts export to PDF, Final Draft (`.fdx`) and Fountain.

> **Status: the editor (Epic 2).** Planning, the foundation, and accounts and projects are done. On the test site you can sign in with an allowed Google account, choose a look, see your project list, and create, rename, duplicate, delete and restore projects. The standard screenplay format is [written down as data](src/lib/script-types/feature.json), citing a public formatting guide and checked by a schema, and opening a project shows the first version of the editor, laid out in that format, with Enter and Tab moving between elements as the format's rules say, and Ctrl + 1–8 or a list in the top bar changing an element directly. It doesn't save yet; that comes next. This project is being planned and built to a written set of standards from the first commit, and the planning itself is part of the repo. See [What's here so far](#whats-here-so-far).

## Live link
[cold-open-bay.vercel.app](https://cold-open-bay.vercel.app) is live, showing a placeholder page for now. A demo you can try without signing up is planned (Epic 9), and the planned address is `coldopen.kfraker.dev`.

## Screenshots
None yet. They'll be added when there's something to show.

## How it's built
Stack, all on free tiers. SvelteKit, TypeScript, Vercel, the Neon database (with Drizzle migrations) and Google sign-in are in place; the rest is planned:

| Part | Choice |
|---|---|
| App | SvelteKit + TypeScript |
| Editor | TipTap / ProseMirror (open-source parts only) |
| Database | Neon Postgres with Drizzle ORM |
| Sign-in | Google, through Better Auth, allow-list only |
| Hosting | Vercel |

Reasons for each choice are in the [decision log](docs/decisions.md).

## How it's tested
**On every push** ([CI workflow](.github/workflows/ci.yml)), and any failure turns the run red:
- formatting, lint and type checks;
- unit tests (Vitest), with a coverage floor that can't drop;
- browser tests in Chromium, Firefox and WebKit, and at Pixel 7 and iPhone 14 sizes (Playwright);
- every browser test of the app also fails on a JavaScript error, a failed request, or a WCAG 2.2 AA accessibility violation (axe), and separate tests prove each of those checks catches its problem;
- a [user flow coverage report](docs/user-flows.md) that names the gaps, and fails if a proven flow loses its test;
- a dependency license check and `npm audit`;
- database migrations applied to a throwaway Postgres, with a check that the schema and the migrations agree;
- tests that the app refuses to start with missing or crossed settings, so it can never fall back to the real database;
- the whole Google sign-in, run end to end in every browser against a real Postgres, with only Google itself faked: allowed accounts get in, everyone else is refused, and signing out ends the session on the server;
- the project access rules, unit-tested against a real Postgres (one owner, at most one co-writer, even when two requests arrive at once), and a browser test that someone else's project is "not found", exactly like one that doesn't exist;
- a performance budget: Lighthouse on mobile settings fails the run if a page loads too slowly or carries too much JavaScript, and a typing benchmark fails it if a keystroke in a 150-page script takes over 50 ms to appear (95th percentile). Both tables are added to each run's summary.

The same formatting, lint and type checks also run before every commit.

**Security scanning:** CodeQL scans the code and workflows on every pull request, and a pull request whose scan finds a high or critical alert can't merge into `main`. Dependabot watches dependencies and proposes updates weekly, and secret scanning blocks a push containing a recognised secret. `main` and `dev` change only through a pull request with every check passing, with no bypass for anyone ([rules](.github/rulesets/README.md), [security policy](SECURITY.md)).

Many of the tests so far prove the checks above actually catch problems; the rest cover sign-in, looks, the project list, creating, renaming, duplicating, deleting and restoring projects, and the editor's layout, pasting, Enter and Tab (one test for every rule in the format, generated from it), and changing elements with shortcuts or the top bar's list.

**Real data stays separate:** local work and the preview use a sandbox database and show a SANDBOX badge; only the live site uses the real one. A setup pointed at the wrong database refuses to start ([how](docs/decisions.md#database-sandbox-2026-11-09)).

This section only describes what's actually running.

## What's here so far
- [Product brief](docs/product-brief.md): the problem, who it's for, goals, non-goals and how success is measured.
- [Roadmap and requirements](docs/requirements/roadmap.md): epics and stories with acceptance criteria.
- [User flows](docs/user-flows.md): every goal a person can achieve in the app, the devices each must be proven on, and which are covered. Generated from the tests.
- [Non-functional targets](docs/nfr.md): measurable speed, size, accessibility, browser and data-safety targets, each with the check that proves it.
- [Architecture](docs/architecture.md) and [services](docs/services.md): how it fits together, its environments, and the free-tier budget.
- [Security and privacy](docs/security.md): the threat model, with the protection and test for each threat.
- [Releasing](docs/releasing.md): versions, database change rules, rollback, and backups.
- [Risks](docs/risks.md) and [how this project is run](docs/process.md).
- [Spike 0.S](docs/spikes/0S-layout.md): a throwaway prototype that proved the editor's page layout is accurate and fast enough before real code depended on it.
- [Spike 2.S](docs/spikes/2S-co-editing.md): a throwaway prototype that tested two ways for two writers to edit one script, live and offline, and chose the one that always ends with identical copies.
- [Decision log](docs/decisions.md): key decisions and why they were made.
- [Contributing](CONTRIBUTING.md): how to run it locally, branches, commits, pull requests, and the Definitions of Ready and Done.
- [Changelog](CHANGELOG.md) (technical) and [release notes](RELEASE_NOTES.md) (plain language).

## What's next
Epic 0 sets up the planning documents and the foundation: requirements, a proof of concept of the page layout, CI, security scanning, previews and the database sandbox. The first usable version, v0.1.0, comes after Epic 3, and will let you write a feature screenplay, import one from Fountain, and export it as a PDF. Epic 4 then adds writing together with a co-writer: at the same time with live cursors and comments, or apart, with offline work merged.

## License
[MIT](LICENSE)
