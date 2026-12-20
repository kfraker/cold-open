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
- **Server:** SvelteKit routes. Every database query, and the live connection, goes through one access layer that requires the current user's project membership and checks their role.

## Data model (first version)
| Table | Holds |
|---|---|
| `users` | Email, name, picture, whether Google verified the email, and the writer's look (empty until chosen on the welcome screen, story 1.3). Only allow-listed writers get a row. |
| `sessions`, `accounts`, `verifications` | Sign-in (story 1.2, Better Auth): a signed-in browser's session; the Google account each writer signs in with (Google's account id, never its tokens); short-lived sign-in checks |
| `projects` | Title, script type, page count (saved by the editor, for the project list; never negative), title page fields, timestamps, and when it was deleted (story 1.8: null unless it's in Recently deleted; after 30 days the daily cleanup removes it and its members) |
| `project_members` | Project, user, role (`owner` or `co-writer`), and when they last opened the comments (added with comments, Epic 4). Partial unique indexes allow one owner and one co-writer per project. Only `src/lib/server/projects.ts` reads or writes it and `projects`, which live in `db/project-tables.ts` (story 1.4). A writer who is on a project can't be deleted, so a project never loses its owner. |
| `scripts` | Project, current document and its version, and the ProseMirror steps since the last saved copy, each with the writer who made it (folded into the saved copy regularly, keeping who wrote what) |
| `comments` | Project, the text they're attached to, author, body (plain text), replies, resolved or not |
| `script_types` | Custom type definitions (JSON), owner |
| `revisions` | Project, compressed snapshot, name (optional), automatic, named or before a merge, created at. Started in 2.7. |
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
