# Contributing

How work gets done on Cold Open. Requirements are written down and agreed before work starts, every change goes through a pull request with passing tests, and a person approves every release to production.

## Branches
- `main` is production. It only changes through a pull request from `dev`, and those pull requests are merged by hand. A [ruleset](.github/rulesets/README.md) enforces the pull request: CI and CodeQL must pass, a pull request whose scan finds a high or critical alert can't merge, and nobody can bypass it, admins included. That the pull request comes from `dev` and is merged by hand is a working rule.
- `dev` also changes only through a pull request with the same checks passing, and can't be force-pushed or deleted.
- If a fix ever has to land on `main` without going through `dev`, merge `main` back into `dev` straight after, so the next release is tested as it will be merged.
- `dev` is where work comes together. Every push to it builds the Vercel preview. Other branches don't deploy. Each story can have its own short-lived branch off `dev` (`story-0.4-skeleton`), merged back by pull request.
- Never push directly to `main`.

## Commits
[Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`, with the story number in the body or summary.

| Type | Use for |
|---|---|
| `feat` | A new feature users can see |
| `fix` | A bug fix (always with a test that failed before the fix) |
| `docs` | Documentation only |
| `test` | Tests only |
| `refactor` | A code change with no change in behavior |
| `perf` | A speed or size improvement |
| `build` / `ci` | Dependencies, tooling or the CI pipeline |
| `chore` | Anything else |

## Pull requests
- Fill in the [template](.github/pull_request_template.md) checklist.
- Each pull request gets an automated code review before a person is asked to review it. A security review runs before anything goes public.
- All required checks must pass. A check that fails intermittently gets investigated until the cause is found. It is never just rerun until it passes.

## Definition of Ready
A story can start when:
- its acceptance criteria are written in [the roadmap](docs/requirements/roadmap.md) and agreed;
- the user flows it touches are listed in `docs/user-flows.md` *(from story 0.3)*;
- its design is known (a mockup, or the agreed design tokens and components);
- anything it depends on is done.

## Definition of Done
A story is done when:
- every acceptance criterion is met and proven by an automated test, or by a named manual check where a test isn't possible;
- browser tests pass on desktop and phone sizes, with no accessibility (axe) violations;
- code coverage hasn't dropped, and the flows it touches are marked covered;
- the changelog, the release notes and any affected docs are updated;
- it has been checked on the `dev` preview.

Items that depend on tooling not yet in place (from Epic 0) apply as soon as that tooling exists.

## Getting started
Install Node.js 24 (the exact version is in `.nvmrc`), then:

```sh
npm ci                            # exact locked versions; also installs the git hooks
npx playwright install chromium   # browser for the browser tests
npm run db:paste-url              # once: connect to the sandbox database (below)
npm run auth:paste                # once per value: set up Google sign-in (below)
npm run dev                       # the app at http://localhost:5173
```

**Connecting to the sandbox.** The app needs `APP_ENV` and `DATABASE_URL`, and won't start without them. Locally they're in `.env`, which Git ignores. To set them without the connection string ever appearing on screen: in Neon, open the `dev` branch → **Connect**, choose the `cold_open_sandbox` database with connection pooling on, click **Copy snippet**, then run `npm run db:paste-url`. It refuses the production database, clears the clipboard, and checks the connection. Local work only ever uses the sandbox. The unit and browser tests don't need it: they use their own settings.

**Setting up sign-in.** The app also needs the Google sign-in settings. Copy each in turn from Google Cloud (see [services.md](docs/services.md#google-sign-in)) and run `npm run auth:paste` after each: the Client ID, the Client secret, then the emails allowed to sign in, separated by commas. It saves each to `.env` without showing it, and adds a random session secret and the local address the first time.

**The browser tests' database.** Browser tests run against a throwaway Postgres. If nothing is listening on port 54329 (the tests' own port, so another Postgres on the usual 5432 is never used), `e2e/test-database.ts` starts a real Postgres 18 from `node_modules` (the `embedded-postgres` package), wiped at the next run. `e2e/accounts.setup.ts` applies the migrations before every run. In CI, the job's Postgres service is used instead. Sign-in in the tests goes through a fake Google (`e2e/fake-google.ts`), and `e2e/google.ts` has the helpers: `signIn(page, WRITER)` signs a test account in.

| Command | What it does |
|---|---|
| `npm run lint` | Prettier formatting check, then ESLint |
| `npm run format` | Fix formatting |
| `npm run check` | Type check (`svelte-check`), failing on warnings |
| `npm run test:unit` | Unit tests in watch mode (add `-- --run` to run once) |
| `npm run test:coverage` | Unit tests once, with coverage (fails if coverage drops) |
| `npm run test:e2e` | Browser tests in all five browser projects, against a production build |
| `npm run flows:report` | User flow coverage after a full browser run (fails if a covered flow lost its test) |
| `npm run flows:update` | Accept new flow coverage, and regenerate `docs/user-flows.md`. Refuses if coverage dropped, unless you add `-- --allow-drop` and say why in the PR |
| `npm run licenses` | Dependency license check |
| `npm run audit:check` | `npm audit`, failing on high or critical advisories except dated exceptions in `scripts/audit.ts` |
| `npm run db:paste-url` | Save the sandbox connection string from the clipboard into `.env`, without showing it |
| `npm run auth:paste` | Save a Google sign-in setting from the clipboard into `.env`, without showing it. `-- --new-secret` puts a new session secret on the clipboard for Vercel instead |
| `npm run db:generate` | Write a migration in `drizzle/` for a change to `src/lib/server/db/schema.ts` |
| `npm run db:check` | Check the migration files are consistent |
| `npm run db:migrate` | Apply new migrations to the sandbox (refuses any other database) |
| `npm run test:perf` | Performance budget: the typing benchmark and Lighthouse, in Chromium (limits in `perf/budget.ts`) |
| `npm test` | Unit tests with coverage, browser tests, the flow report and the performance budget |

For browser tests, install all three engines once: `npx playwright install chromium firefox webkit`.

## Database changes
- Change `src/lib/server/db/schema.ts`, run `npm run db:generate`, and commit the new files in `drizzle/` in the same commit. CI fails if the schema and the migrations disagree.
- Follow expand/contract ([releasing.md](docs/releasing.md#database-changes)): the previous release must still work on the new schema. Never edit a migration that's been merged; fix it with a new one.
- Apply it to the sandbox with `npm run db:migrate`. CI also applies every migration to a throwaway database on every push.

## Styling
- Build pages from the [base components](docs/design.md#base-components) and style them with the [design tokens](docs/design.md#design-tokens). Never write a colour into a page or component: a unit test fails on a hex value or a colour function such as `rgb()`. It doesn't catch named colours like `white`, so code review watches for those. A new colour role goes into every look's palettes in `src/lib/design/looks.ts`, followed by `npm run design:looks`.

## Writing tests
- Import `test` and `expect` from `e2e/fixtures.ts`, not from `@playwright/test`. A test then fails on any JavaScript error, console error, failed request or error response, and on any WCAG 2.2 AA violation when it ends. Requests the browser cancels, for example by navigating away, don't count.
- If a test expects one of those problems, such as a 403 on a refused sign-in, list it narrowly: `test.use({ expectedProblems: [/^HTTP 403: /] })`.
- Tag the user flows a test proves: `test('...', { tag: '@F05' }, async ({ page }) => ...)`. New flows go in `e2e/flows.json` first. After a full run, `npm run flows:update` records the new coverage.
- Tests aren't retried. If a test fails some of the time, find the cause.
- Visual snapshots (`e2e/visual.e2e.ts`) are compared only on the CI runner, because screenshots differ between operating systems. After an intended visual change, run the CI workflow by hand on your branch with "Update visual snapshots" ticked. That run only rewrites the images and always fails on purpose, so it can never pass a deploy check. Download the `visual-snapshots` artifact, check each image in its `e2e/` folder by eye, and commit them; the next push compares against them. A new snapshot test's first run fails and uploads its image the same way, and a mismatch also uploads the actual and diff images under `test-results/`.
- Shared code in `src/lib` needs unit tests. Coverage can't drop below the floor in `vite.config.ts`, and lowering the floor is a visible change that needs a reason.

## Tools and versions
- Node.js version is pinned in `.nvmrc` and `package.json` `engines`.
- Dependencies are exact versions (`save-exact`). `.npmrc` refuses any release less than 14 days old (`min-release-age`), so a just-published hijacked release can't slip in.
- Dependency install scripts are blocked unless approved, and none are. npm's warning about Lefthook's `postinstall` is expected: the hooks are installed by this project's own `prepare` script.
- Before every commit, a Lefthook hook:
  1. formats the staged files (Prettier);
  2. lints them (ESLint, with no warnings allowed);
  3. type-checks the project (`svelte-check`).

  CI runs the same checks, so skipping the hook doesn't skip them.
- Prettier formats code, config and YAML, but not Markdown ([why](docs/decisions.md#app-skeleton-tooling-choices-2026-11-03)).
- Dependencies must use licenses compatible with MIT. CI checks this (`npm run licenses`). Only the open-source parts of TipTap are used, never paid extensions.

## Dependency updates
Dependabot opens update pull requests into `dev` every Monday, only for releases at least 14 days old. Minor and patch updates come grouped in one pull request. Review them like any other change: CI must pass, and check the changelog of anything that changes behavior.

## Secrets
Never commit secrets or paste them into issues, pull requests or chat. Secret scanning with push protection is on, so a push containing a recognised secret is refused. Local settings live in `.env`, which Git ignores. Production secrets live only in the hosting provider's encrypted settings.
