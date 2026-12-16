// The seven looks. Typewriter is the default; writers can choose any of them from launch (decision
// log, 2026-12-03). A look is colours only: every look shares one layout, font and set of shapes,
// set in base.css. Every colour pair the app uses is checked for WCAG 2.2 AA contrast in
// looks.spec.ts, and looks.css is generated from these palettes (npm run design:looks).

/** The colours one look uses in one theme. */
export interface Palette {
	/** The workspace behind the script page. */
	workspace: string;
	/** Side panels and the top bar. */
	surface: string;
	/** Things raised above a panel: the current item, menus, buttons. */
	raised: string;
	/** Dividers and outlines (decorative, so no contrast minimum). */
	border: string;
	/** Main interface text. */
	text: string;
	/** Secondary interface text: counts, hints, labels. */
	muted: string;
	/** Buttons, the current item and highlights. */
	accent: string;
	/** Text on the accent colour. */
	onAccent: string;
	/** Actions that remove something, such as Delete (story 1.8): a warning red in every look. */
	danger: string;
	/** Text on the danger colour. */
	onDanger: string;
	/** The keyboard focus ring. */
	focus: string;
	/** The script page. */
	page: string;
	/** Script text. */
	ink: string;
	/** Secondary marks on the page: scene numbers, page numbers, (MORE). */
	pageMuted: string;
}

export interface Look {
	id: string;
	name: string;
	/** One line describing the feel. */
	summary: string;
	light: Palette;
	dark: Palette;
}

/** Every look, the default (Typewriter) first. */
export const LOOKS: Look[] = [
	{
		id: 'typewriter',
		name: 'Typewriter',
		summary: 'Cream paper, ink blues and a ribbon-red accent.',
		dark: {
			workspace: '#181b20',
			surface: '#22262c',
			raised: '#2d323a',
			border: '#3c424b',
			text: '#ebe6da',
			muted: '#aaa497',
			accent: '#ec7a6b',
			onAccent: '#1d0d0a',
			danger: '#ff8a80',
			onDanger: '#1f0402',
			focus: '#f3a497',
			page: '#fbf7ec',
			ink: '#24221f',
			pageMuted: '#6e665a'
		},
		light: {
			workspace: '#e2dac8',
			surface: '#f2ece0',
			raised: '#faf7f0',
			border: '#d2c8b4',
			text: '#2a251f',
			muted: '#625849',
			accent: '#a1352a',
			onAccent: '#ffffff',
			danger: '#a61b1b',
			onDanger: '#ffffff',
			focus: '#a1352a',
			page: '#fdfaf2',
			ink: '#24221f',
			pageMuted: '#6e665a'
		}
	},
	{
		id: 'studio',
		name: 'Studio',
		summary: 'Warm charcoal and an amber tally-light accent.',
		dark: {
			workspace: '#151413',
			surface: '#211f1d',
			raised: '#2e2b28',
			border: '#3b3733',
			text: '#eee8e0',
			muted: '#ada397',
			accent: '#f0a53a',
			onAccent: '#1a1408',
			danger: '#ff8a80',
			onDanger: '#1f0402',
			focus: '#f6c46f',
			page: '#fbfaf7',
			ink: '#1b1a19',
			pageMuted: '#6b655e'
		},
		light: {
			workspace: '#ddd7cf',
			surface: '#f4f0ea',
			raised: '#fffdfa',
			border: '#d4ccc1',
			text: '#231f1b',
			muted: '#655c53',
			accent: '#9c5307',
			onAccent: '#ffffff',
			danger: '#a61b1b',
			onDanger: '#ffffff',
			focus: '#9c5307',
			page: '#ffffff',
			ink: '#1b1a19',
			pageMuted: '#6b655e'
		}
	},
	{
		id: 'minimal',
		name: 'Minimalist',
		summary: 'Cool greys and a single teal accent.',
		dark: {
			workspace: '#111213',
			surface: '#18191b',
			raised: '#222427',
			border: '#2c2f32',
			text: '#e4e5e7',
			muted: '#9b9ea3',
			accent: '#5cc2b4',
			onAccent: '#06201c',
			danger: '#ff8a80',
			onDanger: '#1f0402',
			focus: '#8ad8cd',
			page: '#ededea',
			ink: '#1c1d1f',
			pageMuted: '#5f6266'
		},
		light: {
			workspace: '#ececeb',
			surface: '#f7f7f6',
			raised: '#ffffff',
			border: '#e0e0de',
			text: '#1c1d1f',
			muted: '#5f6266',
			accent: '#1b6b62',
			onAccent: '#ffffff',
			danger: '#a61b1b',
			onDanger: '#ffffff',
			focus: '#1b6b62',
			page: '#ffffff',
			ink: '#1c1d1f',
			pageMuted: '#5f6266'
		}
	},
	{
		id: 'library',
		name: 'Library',
		summary: 'Forest green, old paper and a brass accent.',
		dark: {
			workspace: '#111915',
			surface: '#18231d',
			raised: '#223028',
			border: '#324238',
			text: '#ece6d3',
			muted: '#aeb09d',
			accent: '#d6b062',
			onAccent: '#1c1406',
			danger: '#ff8a80',
			onDanger: '#1f0402',
			focus: '#e8cb88',
			page: '#f9f5e9',
			ink: '#22211d',
			pageMuted: '#6a6455'
		},
		light: {
			workspace: '#d5dacb',
			surface: '#edf0e5',
			raised: '#f9faf4',
			border: '#c6cdb9',
			text: '#1d2820',
			muted: '#4e5b50',
			accent: '#1f5b3d',
			onAccent: '#ffffff',
			danger: '#a61b1b',
			onDanger: '#ffffff',
			focus: '#1f5b3d',
			page: '#fcf9ef',
			ink: '#22211d',
			pageMuted: '#6a6455'
		}
	},
	{
		id: 'midnight',
		name: 'Midnight',
		summary: 'Deep navy and a soft moonlight-cyan accent.',
		dark: {
			workspace: '#0a1120',
			surface: '#10192b',
			raised: '#19243d',
			border: '#26324c',
			text: '#e2e8f3',
			muted: '#99a6be',
			accent: '#80d2ef',
			onAccent: '#05202e',
			danger: '#ff8a80',
			onDanger: '#1f0402',
			focus: '#aae3f6',
			page: '#edf1f6',
			ink: '#1a1f29',
			pageMuted: '#5c6574'
		},
		light: {
			workspace: '#d6deea',
			surface: '#edf1f8',
			raised: '#fbfcfe',
			border: '#c7d0e0',
			text: '#151f38',
			muted: '#4b5670',
			accent: '#1c5d88',
			onAccent: '#ffffff',
			danger: '#a61b1b',
			onDanger: '#ffffff',
			focus: '#1c5d88',
			page: '#ffffff',
			ink: '#1a1f29',
			pageMuted: '#5c6574'
		}
	},
	{
		id: 'noir',
		name: 'Noir',
		summary: 'Black, white and one red accent, in high contrast.',
		dark: {
			workspace: '#050505',
			surface: '#0f0f0f',
			raised: '#1b1b1b',
			border: '#3a3a3a',
			text: '#f5f5f5',
			muted: '#b3b3b3',
			accent: '#ff5252',
			onAccent: '#140000',
			danger: '#ff8a80',
			onDanger: '#1f0402',
			focus: '#ff8a8a',
			page: '#ffffff',
			ink: '#000000',
			pageMuted: '#595959'
		},
		light: {
			workspace: '#d2d2d2',
			surface: '#f2f2f2',
			raised: '#ffffff',
			border: '#1f1f1f',
			text: '#0a0a0a',
			muted: '#474747',
			accent: '#b1001a',
			onAccent: '#ffffff',
			danger: '#a61b1b',
			onDanger: '#ffffff',
			focus: '#b1001a',
			page: '#ffffff',
			ink: '#000000',
			pageMuted: '#595959'
		}
	},
	{
		id: 'golden-hour',
		name: 'Golden hour',
		summary: 'Dusty rose, plum and a warm coral accent.',
		dark: {
			workspace: '#1c141f',
			surface: '#261b2a',
			raised: '#322437',
			border: '#47344d',
			text: '#f4e7eb',
			muted: '#c0a9b5',
			accent: '#ff9b7b',
			onAccent: '#2a0e06',
			danger: '#ff8a80',
			onDanger: '#1f0402',
			focus: '#ffc1a9',
			page: '#fdf7f3',
			ink: '#2a1f24',
			pageMuted: '#735f69'
		},
		light: {
			workspace: '#ecdad6',
			surface: '#f8ece9',
			raised: '#fff8f6',
			border: '#e0c6c2',
			text: '#2d1a29',
			muted: '#6a4d5f',
			accent: '#a83f27',
			onAccent: '#ffffff',
			danger: '#a61b1b',
			onDanger: '#ffffff',
			focus: '#a83f27',
			page: '#fffaf7',
			ink: '#2a1f24',
			pageMuted: '#735f69'
		}
	}
];

/**
 * The SANDBOX badge: the same yellow in every look and theme, so the sandbox can never be mistaken
 * for the live site.
 */
export const SANDBOX = { background: '#ffd23f', text: '#1a1a1a' };

/** The look a page has until the writer chooses another. */
export const DEFAULT_LOOK = 'typewriter';

/** The look with this id, or undefined. */
export function findLook(id: string): Look | undefined {
	return LOOKS.find((look) => look.id === id);
}

/** A palette's CSS custom properties, one per line, e.g. `--on-accent: #1a1408;`. */
function declarations(palette: Palette, indent: string): string {
	return Object.entries(palette)
		.map(
			([name, value]) =>
				`${indent}--${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: ${value};`
		)
		.join('\n');
}

/**
 * The stylesheet that gives each look its colours: looks.css, generated by `npm run design:looks`
 * and checked against this in looks.spec.ts. An element with `data-look` takes that look's
 * colours, and its theme follows the device unless `data-theme` says otherwise. The page's
 * `<html>` has the default look, so every page has colours.
 */
export function looksCss(): string {
	const blocks = LOOKS.flatMap(({ id, dark, light }) => {
		const look = `[data-look='${id}']`;
		return [
			`${look} {\n\tcolor-scheme: dark;\n${declarations(dark, '\t')}\n}`,
			`@media (prefers-color-scheme: light) {\n\t${look}:not([data-theme='dark']) {\n\t\tcolor-scheme: light;\n${declarations(light, '\t\t')}\n\t}\n}`,
			`${look}[data-theme='light'] {\n\tcolor-scheme: light;\n${declarations(light, '\t')}\n}`
		];
	});
	const shared = `:root {\n\t--sandbox: ${SANDBOX.background};\n\t--on-sandbox: ${SANDBOX.text};\n}`;
	return `/* Generated from looks.ts by npm run design:looks. Don't edit by hand. */\n\n${[shared, ...blocks].join('\n\n')}\n`;
}
