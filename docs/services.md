# Services

How Cold Open connects to each external service, and what each costs. This file holds no secrets. Connection strings and keys live only in the hosting provider's encrypted settings and in the local `.env`, which Git ignores.

*Status: in progress. GitHub, Vercel and Neon are set up; the other rows are filled in with real settings and dashboard paths as their stories are done.*

## Map
| Service | Used for | Set up in | Status |
|---|---|---|---|
| GitHub (`kfraker/cold-open`) | Code, CI (Actions), Dependabot, secret scanning, CodeQL, Releases | 0.1, 0.5, 0.6 | Repo created 2026-11-03. CI (`.github/workflows/ci.yml`) runs on every push, with no secrets. CodeQL (`.github/workflows/codeql.yml`) and Dependabot (`.github/dependabot.yml`) set up 2026-11-05. Repo settings (Settings → Code security): Dependabot alerts on, Dependabot security updates off, secret scanning and push protection on, private vulnerability reporting on. Auto-merge off. Branch rulesets (Settings → Rules → Rulesets) are copied in `.github/rulesets/`: `Protect main` (id 26639104) and `Protect dev` (id 26639105). |
| Vercel (Hobby) | Hosting, `dev` preview, deploy gate | 0.7 | `vercel.json`: installs with `npm ci`; only `main` (production) and `dev` (preview) deploy. Dashboard settings: see [Vercel](#vercel) below. |
| Neon (Free) | Postgres: `main` (real), `dev` (sandbox), separate demo database | 0.8, Epic 9 | Sandbox and production set up in story 0.8: see [Neon](#neon) below. Demo database not yet. |
| Google Cloud | OAuth client for sign-in | 1.2 | Being set up for local and the `dev` preview: see [Google sign-in](#google-sign-in) below. Live comes with the first release that includes sign-in. |
| kfraker.dev DNS | `coldopen.kfraker.dev` pointing at Vercel | 3.8 | Not yet |
| Live connection for co-writing | Sends each writer's changes to the other | 2.S, 4.2 | Chosen in spike 2.S (2026-12-18): a held-open stream (Server-Sent Events) from a Vercel Function, open only while both writers have the script open, checking Neon for new changes a few times a second. No new service. Fits roughly 28–90 hours a month of both writers typing hard; about 10 expected. Built in 4.2. |
| Codecov | Coverage reports on pull requests | Optional follow-up | Not connected. Needs the owner to sign in at codecov.io. The coverage floor works without it ([why](decisions.md#ci-pipeline-design-2026-11-03)). |
| Sentry | Error alerts | before v0.1.0 | Not yet |
| UptimeRobot | Uptime check | before v0.1.0 | Not yet |

## Vercel
Set up 2026-11-09 (story 0.7).

- **Project:** `cold-open` on the `kfraker` Hobby account, imported from GitHub. Framework preset SvelteKit; the build and install commands come from `package.json` and `vercel.json`. Environment variables: see [Settings](#settings) below.
- **Production branch:** `main` (Settings → Environments → Production). Production address: `cold-open-bay.vercel.app` (Vercel added `-bay` because `cold-open.vercel.app` was taken). `coldopen.kfraker.dev` comes in story 3.8.
- **Preview:** `dev` builds at https://cold-open-git-dev-kfraker.vercel.app, behind Vercel's login (Deployment Protection → Vercel Authentication, the default). Other branches don't deploy.
- **Deploy gate:** Settings → Build and Deployment → Deployment Checks lists the four required GitHub checks. They were imported from a commit SHA with **Show All Checks** on, because `main` had no checks yet. `CodeQL` (GitHub's summary check) is not selected. A production deployment is built but not promoted until they all pass on its commit. Force Promote on the deployment page overrides it; it's never used without the owner's say-so.
- **Rollback:** Instant Rollback (see [releasing.md](releasing.md)).

## Settings
The app needs these settings everywhere, with no defaults, except `ALLOWED_EMAILS`, where missing means no one can sign in. A missing or wrong one stops the build or the app with a message saying what's wrong, never repeating a secret (see the [decision log](decisions.md#database-sandbox-2026-11-09)).

| Setting | Local (`.env`) | `dev` preview | Production | CI |
|---|---|---|---|---|
| `APP_ENV` | `sandbox` | `sandbox` | `production` | `sandbox` |
| `DATABASE_URL` | Neon `dev` → `cold_open_sandbox`, pooled | Neon `dev` → `cold_open_sandbox`, pooled | Neon `main` → `cold_open`, pooled | Each job's throwaway Postgres |
| `BETTER_AUTH_SECRET` (secret) | Made at random by `npm run auth:paste` | Its own, from `npm run auth:paste -- --new-secret` | Its own, the same way | A fixed test value, not a secret |
| `BETTER_AUTH_URL` | `http://localhost:5173` | `https://cold-open-git-dev-kfraker.vercel.app` | The live address | `http://127.0.0.1:4173` |
| `GOOGLE_CLIENT_ID` | The sandbox OAuth client | The sandbox OAuth client | The live OAuth client | A made-up ID (Google is faked) |
| `GOOGLE_CLIENT_SECRET` (secret) | The sandbox OAuth client | The sandbox OAuth client | The live OAuth client | A made-up value |
| `ALLOWED_EMAILS` | The owner and partner | The owner and partner | The owner and partner | Two test accounts at `example.com` |
| Where it's set | `npm run db:paste-url` and `npm run auth:paste` | Vercel → Settings → Environment Variables, Preview, branch `dev` only | Vercel → Settings → Environment Variables, Production only | `e2e/settings.ts` and `.github/workflows/ci.yml` |

- On Vercel, both `DATABASE_URL` values are type **Secret**: they can't be read back after saving. `APP_ENV` is type **Config**, which stays readable. In Vercel's Environments picker, choosing `dev` means Preview deployments of the `dev` branch only. The `DATABASE_URL` values are pasted from Neon's Copy snippet straight into Vercel, never through chat or a file. Choose **Secret** before pasting, and never screenshot the add-variable form, because it shows the value until the type is Secret. Leave the Git branch box empty for Production: Vercel rejects a branch on anything but Preview ("environment variables with gitBranch can only be used with target=preview").
- A setting change on Vercel takes effect on the next deployment: Deployments → the deployment's **⋯** → Redeploy.
- On Vercel, `BETTER_AUTH_SECRET` and `GOOGLE_CLIENT_SECRET` are type **Secret**, like `DATABASE_URL`. The other sign-in settings are **Config**. `ALLOWED_EMAILS` holds real email addresses, so it's never committed: it's only in Vercel and `.env`.
- Each environment has its own Google client secret (the sandbox client holds two: one for `.env`, one for the `dev` preview, set up 2026-12-09). Google shows a secret only when it's made, and allows two per client; to replace one, disable and delete it in Google Cloud, then add a new one.
- `VERCEL_ENV` is set by Vercel itself. The app uses it to check that a preview is a sandbox and production is production, and that `BETTER_AUTH_URL` starts with https:// on any Vercel deployment.
- The address Neon shows for a pooled connection has `-pooler` in its host. Migrations use the same address without it.

## Google sign-in
Story 1.2. Google Cloud is free for sign-in, and uses the owner's existing Google account.

- **Project:** `Cold Open` in the Google Cloud console (console.cloud.google.com).
- **Consent screen** (APIs & Services → OAuth consent screen, called Google Auth Platform → Branding and Audience in newer consoles): app name Cold Open, user type **External**, publishing status **Testing**, with the owner and partner added as test users. In Testing, Google itself only lets listed test users sign in, a second gate in front of `ALLOWED_EMAILS`. Scopes: only the defaults (`openid`, email, profile).
- **Sandbox OAuth client** (Clients → Create client → Web application), named `Cold Open sandbox`. Authorised redirect URIs:
  - `http://localhost:5173/api/auth/callback/google`
  - `https://cold-open-git-dev-kfraker.vercel.app/api/auth/callback/google`
- **Live OAuth client:** a separate client, so the live site never shares a secret with the sandbox, created with the first release that includes sign-in, with the live address's callback.
- **Setting it up locally:** copy each value in turn and run `npm run auth:paste` after each one: the Client ID, the Client secret, then the allowed emails separated by commas. The script recognises which is which, saves it to `.env` without showing it, clears the clipboard after the secret, and adds a random session secret and the local address the first time.
- **On Vercel:** add the five sign-in settings to Preview (branch `dev`). For `BETTER_AUTH_SECRET`, run `npm run auth:paste -- --new-secret` and paste from the clipboard. Copy the client secret from Google Cloud straight into Vercel.
- **The fake Google in tests** (`e2e/fake-google.ts`) stands in for Google's sign-in page and token exchange, so CI never needs a Google account or secret.

## Neon
Set up 2026-11-15 (story 0.8).

- **Project:** `cold-open`, ID `spring-grass-34506834`, Free plan, AWS US East 1 (N. Virginia), Postgres 18.
- **Created through Vercel's Neon integration** (Vercel → Storage → Create Database → Neon), because Neon accounts made through Vercel can't create projects directly. Sign in to Neon with Vercel's **Open in Neon** button. Auth and Realtime were left off.
- **Not connected to the Vercel project, on purpose.** "Connect Project" was skipped: it would add a `DATABASE_URL` for Neon's default database to Production and Preview, so previews would get a database nobody chose. The two `DATABASE_URL` values are added by hand instead (above).
- **Branches:** `main` (default; production) and `dev` (sandbox, a child of `main`, auto-delete **Never**). `dev` was created before any database, so it didn't copy `cold_open`.
- **Databases:** `cold_open` exists only on `main`; `cold_open_sandbox` only on `dev`. Neon's default `neondb` is left alone and unused; the app refuses it.
- **To get a connection string:** the branch → **Connect** → choose the database, keep connection pooling on → **Copy snippet**. Check the database name before pasting anywhere.
- **Resetting the sandbox** (`dev` → Reset from parent) replaces it with a copy of `main`, which doesn't have `cold_open_sandbox`. The sandbox then refuses to start until `cold_open_sandbox` is created again on `dev` and `npm run db:migrate` is rerun. Don't reset it once `main` holds real data, because the reset copies that data into the sandbox.

## Cost budget
Every service is on a free plan. The limits below are what's published as of 2026-11. Each one is re-checked against the provider's pricing page when its story is set up, and corrected here if it differs.

| Service | Free-tier limit that matters | Expected use | What happens near the limit |
|---|---|---|---|
| GitHub Actions | Unlimited minutes for public repos | Every push, plus at most one scheduled job a day | n/a |
| Vercel Hobby | Non-commercial use only; about 100 GB bandwidth a month | Personal use plus occasional reviewers | Far below the limit; Cold Open stays non-commercial |
| Neon Free | 1 GB storage per project; 100 CU-hours of compute per project a month (as shown when the project was created, 2026-11-15); short point-in-time restore window | Text scripts are small (about 100–300 KB each); revisions are the main growth | Revisions are compressed and thinned out over time; usage is noted here each release; old automatic snapshots are pruned first |
| Sentry Developer | About 5,000 errors a month | Very low | Alert rules limit noise; script text is never sent |
| UptimeRobot Free | 50 monitors, checking every 5 minutes | 1–2 monitors | n/a |
| Codecov | Free for public repos | Every pull request | n/a |
| Google OAuth | Free | Sign-in only | n/a |

Anything that can't be done for free goes in the [decision log](decisions.md), with the closest free alternative.
