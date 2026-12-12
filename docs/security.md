# Security and privacy

## What data is held
| Data | Where | Sensitivity |
|---|---|---|
| Scripts, notes, title pages and revisions | Neon (`main`); a copy in the writer's own browser (IndexedDB) | **High.** Unpublished creative work. |
| Email, name and picture from Google; Google's account id | Neon `users` and `accounts`. Google's tokens are never stored, and IP addresses aren't recorded. | Personal data |
| Comments, and who belongs to each project | Neon | **High** for comments (they're about the script); personal data for membership |
| Session cookie | Browser | Grants account access |
| Preference cookies (look, theme, which side panels are open) | Browser | Low. No personal data; not `HttpOnly`, because the page changes them. |
| Demo workspaces | Separate demo database, deleted after 24 hours | Low. Visitors are warned not to enter anything private. |
| Backups | Encrypted files (see [releasing.md](releasing.md)) | Same as the scripts they contain |

**Never logged or sent to third parties:** script text, notes, titles and title page contents. Error reports carry ids and error details only.

## Threat model
| # | Threat | Protection | Proven by |
|---|---|---|---|
| T1 | Another signed-in user reads or changes your project, or a co-writer does something only the owner may | Every query goes through one access layer that checks project membership and role. Missing or not-yours both return "not found." | Unit tests of the access layer against a real Postgres (story 1.4): a non-member, a missing project and a malformed id all get "not found"; each owner-only action is refused to the co-writer; a removed co-writer loses access; two co-writers added at once can't both succeed; no other file touches the project tables. Browser tests as a non-member, expecting "not found": the project page (1.5: someone else's project, a missing one and a malformed id); each API and export as they arrive (CI) |
| T13 | The live connection is used without membership, or a removed co-writer keeps receiving changes | Membership is checked when the connection opens and on every change. Removing a member closes their connection. | Two-browser tests: a non-member can't connect; a removed co-writer stops receiving changes at once (CI) |
| T14 | A removed co-writer keeps a copy of the script | Their browser copy is deleted when they're removed or next open the app. Only the owner can duplicate a project, so a co-writer can't keep a copy on the server. **Limit:** anything they already saved or exported can't be taken back. | Browser test that the copy is gone after removal (CI); the limit is stated here |
| T2 | Someone outside the allow-list signs in | `ALLOWED_EMAILS` is checked before an account is created, on every sign-in and on every request, and the email must be verified by Google. A missing or empty setting allows **no one**. Every page needs a signed-in writer except a short list, and Better Auth's other sign-in addresses (passwords, account changes) answer "not found". | Unit tests of the full sign-in with a fake Google: unlisted, unverified and removed accounts refused, an empty list refuses everyone, no account created. Browser tests: refused account (F02), private pages send a signed-out visitor to sign in, unused sign-in addresses answer "not found" (CI) |
| T3 | Harmful content arrives through an imported file or a paste (cross-site scripting) | The editor accepts only known script node types and plain text, plus bold, italic and underline, never raw HTML. Pasted HTML is read only for those three styles through an allow-list, and everything else in it is dropped. Imports are converted to those nodes. A strict Content Security Policy is set. | Unit tests with hostile Fountain, FDX, comments, and pasted HTML (including styled HTML); CSP header test (CI) |
| T4 | An FDX file tries XML attacks (entity expansion, external entities) or is huge | Parsed with the browser's `DOMParser`, which doesn't load external entities. Import is refused above a size and node-count limit. | Tests with an entity-bomb file and an oversized file (CI) |
| T5 | Cross-site request forgery or a stolen session | SvelteKit's origin check on form and API posts. Session cookies are `Secure`, `HttpOnly` and `SameSite=Lax`. Security headers are set (HSTS, `X-Content-Type-Options`, `Referrer-Policy`, frame blocking). | Cookie checks (`HttpOnly` and `SameSite=Lax` in a browser test; `Secure` on https in a unit test); a sign-out posted from another site is refused; after sign-out a copy of the old cookie no longer works (CI). Security headers: still to come. |
| T6 | Demo misuse (spam, storage abuse, reaching real data) | Separate demo database with no route to real accounts. Caps on script size, projects and request rate. 24-hour cleanup. | Browser tests of each limit and of the cleanup job (CI) |
| T7 | Script or comment text leaks through logs or error reports | Sentry's `beforeSend` scrubs request bodies, editor content, comment text and live-connection messages. Server logs record ids, not content. | Unit tests of the scrubber with a sample script, a comment and a live-connection message (CI) |
| T8 | Secrets leak | Push protection and secret scanning on the repo. Secrets live only in Vercel and the local `.env`. Connection strings and the Google client secret are entered from the clipboard by scripts that never display them (`npm run db:paste-url`, `npm run auth:paste`), and each environment has its own session secret. | GitHub secret scanning (CI); `.gitignore` check |
| T9 | A compromised or vulnerable dependency | Lockfile committed; Dependabot updates aimed at `dev`; `npm audit` and a license check in CI; CodeQL. | CI |
| T10 | Backups expose scripts | Backups are encrypted before they leave the CI runner. Nothing unencrypted is uploaded, because artifacts on a public repo can be downloaded by any signed-in GitHub user. | Backup job test: the uploaded file can't be read without the key (CI) |
| T11 | A bad release damages data | Database changes use expand/contract and only move forward. A Neon snapshot is taken before each production migration. | See [releasing.md](releasing.md); migration tests (CI) |
| T12 | Development or testing touches real data | Each environment has its own database: `cold_open_sandbox` on Neon's `dev` branch, `cold_open` on `main`, and a throwaway Postgres in CI. `APP_ENV` must match the database name, a Vercel preview must be a sandbox, and missing settings have no fallback, so a wrong setup refuses to start or fails its build. Everything except the live site shows a SANDBOX badge. Migration and local scripts refuse anything but the sandbox. | Unit tests of every settings check; browser tests that start the app with missing and crossed settings, and check the badge (CI) |

## Reviews
- Each pull request gets an automated code review before the owner reviews it.
- A full security review (`/security-review`) runs before co-writing ships (4.6), and before anything goes public: the demo (Epic 9) and v1.0.0. Findings are fixed or logged with a reason.
