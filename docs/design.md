# Design

How Cold Open looks, and the rules every page follows. The decisions behind it are in the [decision log](decisions.md): the dark studio layout (2026-11-03), seven looks with Typewriter as the default (2026-12-03), and looks that change colours only (2026-12-03).

## Layout

The white script page sits on a workspace, with a navigator on the left and a details panel on the right. Both panels collapse, and become drawers on narrower screens. A top bar holds the script's title, the save status, the element picker, page zoom, the theme toggle and the panel buttons. Phones swap the element picker for a bar of element buttons above the keyboard.

The layout is one component, the [app shell](#the-app-shell). The mockup on the sandbox (`/mockups/typewriter`, and one page per look) is built on it, with a sample script page.

## The app shell

`src/lib/shell/AppShell.svelte` draws the frame every app page shares:
- **Top bar:** the navigator button, the page's title, the page's own tools (such as zoom), Settings, Help, the light/dark toggle and the details button. Help (story 2.4) has "Keyboard shortcuts", a dialog listing the script type's shortcuts, which `?` (outside text fields) and Ctrl/⌘ + `/` (anywhere) also open. Help is hidden on phones (below 50rem), where the title needs the room and the shortcuts need a keyboard. The look's accent runs along its top edge.
- **Side panels:** on a desktop they collapse, and the writer finds them as they left them. Below 75rem wide the details panel is a drawer, and below 50rem both are. A drawer takes focus, closes with Escape, its button or the backdrop, and makes everything behind it unusable until it closes. Drawers always start closed, so the page is never covered when the app opens. On a phone the Settings menu lines up with the top bar's right edge, so it fits on the narrowest screens.
- **Workspace:** scrolls on its own, with a faint wash of the accent at the top.

**Settings** opens a menu with the seven looks, each with swatches of its own colours, and the theme: System (follow the device), Light or Dark. A choice applies at once, so arrowing through the looks previews each one. The toggle beside it switches between light and dark directly.

The look, the theme and which panels are open are kept in cookies on the device (decision log, 2026-12-07). The server reads them and sends each page already in the writer's look and theme, with the panels as they were. Once signed in, the look comes from the writer's account instead (story 1.3), so it's the same on every device; Settings saves a new look there too, and the cookie keeps it for the sign-in page after signing out. The theme and panels stay per device.

**Welcome screen** (`/welcome`, story 1.3): the first time a writer signs in, they choose a look from seven cards, each a small scene (workspace, accent stripe and a script page) in that look's own colours, in the device's theme. Typewriter starts chosen; choosing a card turns the whole screen to that look at once, and "Continue" saves it. The cards are native radio buttons, four across on a desktop and two on a phone.

**Project list** (`/`, story 1.5): the app's top bar without the side panels, with Sign out beside Settings. Projects are cards in a grid, last edited first, three or four across on a desktop; on a phone, one per row, with a small title page beside the details. Each card shows a small title page in the look's colours, the title, the script type and page count, and when it was last edited ("2 hours ago", "yesterday", then the date; hover or focus shows the full date and time, and Escape hides it). A project shared with you has a "Shared by" pill in the accent colour. With no projects, a short welcome and a "New project" button.

**Editor** (`/projects/<id>`, story 2.2): the white script page on the workspace, actual size or smaller if there isn't room. The top bar has "Your projects", the script's title and a ⋯ project menu (Rename, and Delete for the owner, in the warning red), the save status (2.6: "Saved", "Saving…" or "Offline – saved on this device" in the muted grey, words only; a problem such as "Couldn’t save – trying again" or "Signed out – saved on this device" in the warning red, with screen readers told only of problems and their end), Undo and Redo (2.8: curved-arrow icons with their keys in a tooltip, greyed out with nothing to undo or redo; in the phone toolbar on phones, 2.9), and the element picker ("Element: Dialogue ▾", story 2.4), a list of the elements with the current one ticked and each one's shortcut, which changes the element and goes back to the script. The details panel shows the element and the project's type. There's no navigator until it has scenes to list. On a phone the title takes the top bar's room (the project list is a Back away), and a toolbar at the bottom of the screen holds the rest (2.9, owner's choices 2026-12-23): Next, which does what Tab does and names what it gives ("→ Character"), greyed out where Tab would do nothing; the element as a compact picker ("Action ▾") whose list opens above; and Undo and Redo on the right. It's always there on the script page, and rises above the on-screen keyboard while it's open, with the cursor kept in view above it. Enter and Tab move between elements as the script type's rules say (2.3); Tab stays in the script, and Escape then Tab leaves it, which screen readers are told through the script's description. Ctrl (⌘ on a Mac) + 1–8 changes the element (2.4). If the sign-in ends while writing, a dialog, "Sign in to keep saving", says the changes are kept on this device and offers "Sign in with Google", which comes back to the same place in the script (2.6). Leaving with changes the server hasn't confirmed saves them and goes; only if that fails or takes over 3 seconds does a dialog ask "Leave before saving?", with Stay focused and Leave (2.6). A script is edited in one tab at a time: in another tab, the page shows "Open in another tab" where the script would be, with a short explanation and a focused Edit here button; the tab it's taken from shows "Now being edited in another tab" (owner's choice, 2026-12-22). When a merge couldn't keep some of the writer's text (2.7), a notice sits above the script until closed: a raised panel with an accent bar on its left, the heading "Merged – 1 piece of your text couldn’t be kept" with a small Close button, a muted line saying it was in lines deleted elsewhere and that a copy from before the merge was saved, then each piece in quotation marks with a small Copy button that reads "Copied" once it has (owner's choice, 2026-12-22). Writing carries on underneath.

## Looks and themes

A look is a pair of palettes, light and dark, and nothing else. All seven share one layout, font and set of shapes.

| Look | Feel |
|---|---|
| Typewriter (default) | Cream paper, ink blues and a ribbon-red accent |
| Studio | Warm charcoal and an amber tally-light accent |
| Minimalist | Cool greys and a single teal accent |
| Library | Forest green, old paper and a brass accent |
| Midnight | Deep navy and a soft moonlight-cyan accent |
| Noir | Black, white and one red accent, in high contrast |
| Golden hour | Dusty rose, plum and a warm coral accent |

The theme follows the device's light or dark setting unless the writer chooses Light or Dark in Settings or with the toggle.

## Design tokens

Tokens are CSS custom properties. Pages and components use them, and never write a colour of their own.

### Colours: one set per look and theme

Defined in [`src/lib/design/looks.ts`](../src/lib/design/looks.ts). `npm run design:looks` writes them to `looks.css`.

| Token | Used for |
|---|---|
| `--workspace` | The workspace behind the script page, and the page body |
| `--surface` | Side panels and the top bar |
| `--raised` | Things raised above a panel: the current item, menus, buttons on hover |
| `--border` | Dividers and outlines (decorative) |
| `--text` | Main interface text |
| `--muted` | Secondary text: counts, hints, labels |
| `--accent` | The main button, the current item, pressed toggles, highlights |
| `--on-accent` | Text on the accent |
| `--focus` | The keyboard focus ring |
| `--page` | The script page |
| `--ink` | Script text |
| `--page-muted` | Secondary marks on the page: page numbers, (MORE) |

How a page picks its colours:
- An element with `data-look="studio"` (any look's id) takes that look's colours.
- `data-theme="light"` or `"dark"` on the same element overrides the device setting.
- `<html>` has `data-look="typewriter"`, so every page starts in the default look.

### Shared: the same in every look

Defined in [`src/lib/design/base.css`](../src/lib/design/base.css).

| Token | Value |
|---|---|
| `--font-ui` | The device's own font (Segoe UI on Windows, San Francisco on Apple devices) |
| `--font-script` | Courier Prime, 12pt on the page |
| `--text-2xs` … `--text-xl` | Type sizes: 11, 12, 13, 14, 15 (body), 17 and 18px |
| `--radius`, `--radius-pill` | 6px corners, and fully round ends for pills and chips |
| `--shadow-drawer`, `--shadow-page`, `--backdrop` | Black at a set strength, so they read in every look |
| `--sandbox`, `--on-sandbox` | The SANDBOX badge's yellow and its text, generated from `looks.ts` |

`base.css` also sets the base rules:
- Border-box sizing.
- No page margin.
- The body's colours and font.
- Links in the surrounding text colour, underlined.
- Drop-down lists (`<select>`) in the look's colours. They stay the browser's own control rather than a component.
- The focus ring.
- `.visually-hidden` and the `.eyebrow` caption style.

## Base components

In [`src/lib/components/`](../src/lib/components/). Use these instead of styling a new button or control.

| Component | What it is |
|---|---|
| `Button` | A text button. `variant="primary"` is the one main action in a place, filled with the accent. The default, secondary, is outlined; with `pressed` it's a toggle that fills with the accent. `size="sm"` for toolbars. |
| `IconButton` | A button that shows only an icon. `label` is required, because it's the button's name for screen readers. It's outlined in the accent while `aria-expanded` is true. |
| `Icon` | A decorative line icon: navigator, details, zoom out, zoom in, sun, moon, help, chevron down. |
| `Menu` | A button that opens a list of actions below it, closed by Escape, a click elsewhere or tabbing out, with arrow keys between actions. An icon button (⋯ by default), or a text button with a ▾ when given a `button` snippet. The action marked `aria-current="true"` takes focus when it opens. |
| `ToggleGroup` | A named row of buttons where one is chosen, announced as pressed. `variant="tabs"` shares the row equally; `"pills"` sits side by side. |
| `AppShell` | The app's frame (see [The app shell](#the-app-shell)). In `src/lib/shell/`. |
| `SettingsMenu` | The look and theme menu in the top bar, as native radio buttons. Part of the shell. |
| `HelpMenu` | The top bar's Help menu and the keyboard shortcuts dialog. Part of the shell. |

Each component has unit tests in a real browser (`components.svelte.spec.ts`, `shell.svelte.spec.ts`). Coverage of `src/lib` stays at 100%.

## Rules, and what checks them

| Rule | Checked by |
|---|---|
| Every colour pair meets WCAG 2.2 AA in all 14 palettes, and the SANDBOX badge: 4.5:1 for text, 3:1 for the focus ring | `looks.spec.ts` (unit test) |
| `looks.css` matches the palettes | `looks.spec.ts`: run `npm run design:looks` after changing a palette |
| No hex colour or colour function (`rgb()`, `hsl()` and the like) is written outside the tokens. Named colours such as `white` aren't caught, so code review checks for them. The typing benchmark page is the one listed exception. | `stray-colours.spec.ts` |
| Every look puts every button, panel and the page in the same place | `e2e/mockups.e2e.ts`, at five widths |
| Every look passes axe in both themes, and so do real pages in the default look | `e2e/mockups.e2e.ts`, `e2e/looks.e2e.ts`, on all five browsers and devices |
| The shell looks as it did, in both themes, on a desktop and both phone sizes | `e2e/visual.e2e.ts`: screenshots compared on the CI runner |
| A writer's look, theme and panels are remembered, and drawn right from the first paint | `e2e/shell.e2e.ts` |

## Adding a look

1. Add a palette pair to `LOOKS` in `looks.ts`.
2. Run `npm run design:looks`.
3. Run the unit tests. The contrast test names any pair that falls short.

Nothing else changes: the components and layout already use the tokens.
