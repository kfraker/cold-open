# Architecture

How Cold Open is put together. How each external service is connected, and its free-tier limits, are in [services.md](services.md).

## Components
```mermaid
flowchart LR
  subgraph Browser
    UI[SvelteKit pages<br/>three-pane layout]
    ED[TipTap editor<br/>typed script elements]
    LE[Layout engine<br/>pure TypeScript]
    PDF[PDF export]
    IO[Fountain / FDX<br/>import and export]
    IDB[(IndexedDB<br/>browser copy)]
  end
  CO[Co-writer's browser<br/>same parts]
  subgraph Vercel
    SV[SvelteKit server<br/>routes and API]
    AU[Better Auth<br/>Google sign-in]
  end
  DB[(Neon Postgres)]
  G[Google OAuth]

  ED --> LE --> UI
  LE --> PDF
  IO <--> ED
  ED <--> IDB
  ED <-- changes, merged --> SV
  CO <-- changes, merged --> SV
  SV --> DB
  AU --> G
  UI --> SV
```

- **Editor:** each paragraph is a script element node (scene heading, action, character, and so on) with its type stored on the node (`src/lib/editor/`, story 2.2). The script type's definition decides which elements exist and how Enter and Tab move between them: each text element's `keys` (story 2.3), applied by the editor's key handling in `script-schema.ts`.
- **Script type definitions:** JSON checked against a schema (`src/lib/script-type-schema.ts`, Zod). Built-in types ship with the app in `src/lib/script-types/`, and custom types are stored per user. The editor, the layout engine and export all read the same definition. Each names its formatting guide, its page margins, the element a new script starts with, and for each element its indent and width from the left margin, alignment, capitals and blank lines before, all on the fixed grid below.
- **Layout engine:** a pure function from a script and its type definition to lines and pages. It uses a fixed grid: 12pt Courier Prime, 10 characters per inch, 6 lines per inch, on US Letter. It handles page breaks, (MORE) and (CONT'D), and dual dialogue. It has no browser or server dependencies, so it can be unit-tested in isolation. The page view and the PDF export both use it. In the editor, page breaks are ProseMirror decorations, recalculated about 150 ms after typing pauses and moved along with the text in between ([spike 0.S](spikes/0S-layout.md)).
- **Saving and co-writing:** edits are kept in IndexedDB first, then sent to the server in a form that merges, so changes from the co-writer, another tab or offline work combine with no "which copy" dialog. The form is ProseMirror's own collaboration ([spike 2.S](spikes/2S-co-editing.md)): the server keeps one ordered list of steps, each with its writer, and refuses a browser's steps if someone else's came first; the browser re-bases and sends again. Anything a merge drops is shown to the writer, who can restore it from the snapshot taken before the merge. While both writers have the script open, a held-open stream from a Vercel Function sends each one the other's steps; otherwise there is no live connection.
  - **Autosave (story 2.6):** the editor tracks its unconfirmed steps with `prosemirror-collab`, and `src/lib/editor/saving.ts` posts them to `/api/projects/<id>/script` about 1 second after typing pauses, at most 1,000 a request, with a 10-second time limit. The answer is `saved`, `behind` (the steps another editor saved first, which the editor re-bases on and sends again; a retry whose answer was lost gets its own steps back and knows them by its editor id) or `gone` (too far behind, for 2.7 to merge). Failures retry after 1, 2, 4, 8 and 16 seconds, then every 30. The server (`projects.ts`) applies and checks every step against the script type before keeping it (threat T15), and keeps the latest scripts it worked out in memory, checked against the database's version on each save, so a save doesn't read the whole script back. Signed out, `/api/` addresses answer 401 instead of sending the browser to sign in. Scripts and changes already kept aren't checked against their type again when read, so they still open if a type changes; a type change that removes an element or extension still needs the scripts using it updated before they can be saved again.
  - **Device copy (story 2.6):** while changes can't be sent (offline, the server failing, signed out, or refused), they're kept in IndexedDB (`device-copy.ts`): the script as the server last confirmed it, the unsent steps, the editor's id and the cursor, one per writer and project. The project page opens from it if it can be rebuilt (otherwise from the server), sends the steps, and forgets it once they're saved. A save answered "not found" keeps what's unsent, as the project may be in Recently deleted; the project list forgets copies of projects the writer is no longer on (threat T14). One tab edits a script at a time (`one-tab.ts`, a Web Lock per project, handed over through a BroadcastChannel once the tab giving it up has saved), as tabs share the device copy.
  - **Offline writing and merging (story 2.7):** every change is kept in the device copy before it's sent, so a reload or a crashed tab loses nothing. The copy's script is made into text while the writer pauses; between pauses it builds on the last one, with the editor's own saved changes after it. When others' changes came first, the editor re-bases on them (`merge.ts` lists any text it can't keep: text typed into lines deleted elsewhere). Changes that were held up, or a merge that lost text, save a snapshot of the server's copy first, in `revisions`, with the lost text, and the page lists it above the script. If the server has folded away the changes the editor's are built on, the editor fetches the script (GET) and merges with the differences between the copies instead. Opening the app with no connection comes in 2.13.
- **Server:** SvelteKit routes, and `/api/` addresses for the app's own code (saving, story 2.6). Every database query, and the live connection, goes through one access layer that requires the current user's project membership and checks their role.

## Data model (first version)
| Table | Holds |
|---|---|
| `users` | Email, name, picture, whether Google verified the email, and the writer's look (empty until chosen on the welcome screen, story 1.3). Only allow-listed writers get a row. |
| `sessions`, `accounts`, `verifications` | Sign-in (story 1.2, Better Auth): a signed-in browser's session; the Google account each writer signs in with (Google's account id, never its tokens); short-lived sign-in checks |
| `projects` | Title, script type, page count (saved by the editor, for the project list; never negative), title page fields, timestamps, and when it was deleted (story 1.8: null unless it's in Recently deleted; after 30 days the daily cleanup removes it and its members) |
| `project_members` | Project, user, role (`owner` or `co-writer`), and when they last opened the comments (added with comments, Epic 4). Partial unique indexes allow one owner and one co-writer per project. Only `src/lib/server/projects.ts` reads or writes it and `projects`, which live in `db/project-tables.ts` (story 1.4). A writer who is on a project can't be deleted, so a project never loses its owner. |
| `scripts` | Story 2.6: project, a saved copy of the script (ProseMirror JSON) and its version, who wrote what in it (stretches of the script, each with its writer's id), and the script's version now. No row until it's first saved, so a new script is an empty one at version 0. Deleting the project deletes it. |
| `script_changes` | Story 2.6: the ProseMirror steps since the saved copy, one row per save, from one version to the next, with the editor that sent them and the writer who made them. The key (project, from version) refuses a second save built on the same version. Once 1,000 steps build up, the server folds them into the saved copy, keeping who wrote what, and keeps the last 1,000 for an editor catching up. Only `projects.ts` reads or writes it and `scripts`, as for `projects`. |
| `comments` | Project, the text they're attached to, author, body (plain text), replies, resolved or not |
| `script_types` | Custom type definitions (JSON), owner |
| `revisions` | Story 2.7: project, the script's version, the script (ProseMirror JSON) and who wrote what in it, why it was saved (`before-merge` for now), the text the merge couldn't keep, the writer whose merge it was, and when. Saved before an editor's held-up changes are merged with others', in the same transaction as the changes. Deleting the project deletes them; only `projects.ts` reads or writes them. Epic 7 adds automatic and named snapshots (7.1), compression, and restoring (7.4). |
| `notes`, `cards` | Project notes and beat board cards, with position and links to scenes |
| `character_notes`, `location_notes` | Notes about names found in the script |

Characters and locations themselves are taken from the script automatically and aren't stored separately.

## Environments
| | Local | Preview (`dev`) | Live (`main`) | Demo | CI |
|---|---|---|---|---|---|
| Code | Working copy | Last push to `dev` | Last merge to `main` | Same as live | The commit under test |
| Database | Neon `dev` branch, `cold_open_sandbox` | Neon `dev` branch, `cold_open_sandbox` | Neon `main`, `cold_open` (real data) | Separate demo database | Throwaway Postgres in the CI runner |
| `APP_ENV` | `sandbox` | `sandbox` | `production` | Its own value, decided in Epic 9 | `sandbox` |
| Badge | SANDBOX | SANDBOX | none | DEMO banner | n/a |
| Sign-in | Google (allow-list) | Google (allow-list) | Google (allow-list) | None ("Try it") | Test session |

A preview from any branch other than `dev` has no database setting, so its build fails rather than reaching real data. `APP_ENV` must match the database name, so a sandbox given production's connection string refuses to start. Settings are listed in [services.md](services.md#settings).
