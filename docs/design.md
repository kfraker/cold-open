# Design

How Cold Open looks, and the rules every page follows. The decisions behind it are in the [decision log](decisions.md): the dark studio layout (2026-11-03), seven looks with Typewriter as the default (2026-12-03), and looks that change colours only (2026-12-03).

## Layout

The white script page sits on a workspace, with a navigator on the left and a details panel on the right. Both panels collapse, and become drawers on narrower screens. A top bar holds the script's title, the save status, the element picker, page zoom, the theme toggle and the panel buttons. Phones swap the element picker for a bar of element buttons above the keyboard.

The mockup on the sandbox (`/mockups/typewriter`, and one page per look) shows the whole layout. It's built from the same tokens and components as the app.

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

The theme follows the device's light or dark setting unless the page says otherwise.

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
| `Icon` | A decorative line icon: navigator, details, zoom out, zoom in, sun, moon. |
| `ToggleGroup` | A named row of buttons where one is chosen, announced as pressed. `variant="tabs"` shares the row equally; `"pills"` sits side by side. |

Each component has unit tests in a real browser (`components.svelte.spec.ts`). Coverage of `src/lib` stays at 100%.

## Rules, and what checks them

| Rule | Checked by |
|---|---|
| Every colour pair meets WCAG 2.2 AA in all 14 palettes: 4.5:1 for text, 3:1 for the focus ring | `looks.spec.ts` (unit test) |
| `looks.css` matches the palettes | `looks.spec.ts`: run `npm run design:looks` after changing a palette |
| No hex colour or colour function (`rgb()`, `hsl()` and the like) is written outside the tokens. Named colours such as `white` aren't caught, so code review checks for them. The yellow SANDBOX badge and the typing benchmark page are the listed exceptions. | `stray-colours.spec.ts` |
| Every look puts every button, panel and the page in the same place | `e2e/mockups.e2e.ts`, at five widths |
| Every look passes axe in both themes, and so do real pages in the default look | `e2e/mockups.e2e.ts`, `e2e/looks.e2e.ts`, on all five browsers and devices |

## Adding a look

1. Add a palette pair to `LOOKS` in `looks.ts`.
2. Run `npm run design:looks`.
3. Run the unit tests. The contrast test names any pair that falls short.

Nothing else changes: the components and layout already use the tokens.
