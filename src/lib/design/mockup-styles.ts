// The three looks shown as mockups in story 0.10. The owner picks one for launch; the others may
// return later as user-selectable styles. Every colour pair a page uses is checked for WCAG 2.2 AA
// contrast in mockup-styles.spec.ts.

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
	/** The keyboard focus ring. */
	focus: string;
	/** The script page. */
	page: string;
	/** Script text. */
	ink: string;
	/** Secondary marks on the page: scene numbers, page numbers, (MORE). */
	pageMuted: string;
}

export interface MockupStyle {
	id: string;
	name: string;
	/** One line describing the feel, shown on the mockup. */
	summary: string;
	/** The interface font stack (the script itself is always Courier Prime). */
	uiFont: string;
	light: Palette;
	dark: Palette;
}

const SYSTEM = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';

export const MOCKUP_STYLES: MockupStyle[] = [
	{
		id: 'studio',
		name: 'Film studio',
		summary: 'Warm charcoal, an amber tally-light accent, slate-board labels.',
		uiFont: SYSTEM,
		dark: {
			workspace: '#151413',
			surface: '#211f1d',
			raised: '#2e2b28',
			border: '#3b3733',
			text: '#eee8e0',
			muted: '#ada397',
			accent: '#f0a53a',
			onAccent: '#1a1408',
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
			focus: '#9c5307',
			page: '#ffffff',
			ink: '#1b1a19',
			pageMuted: '#6b655e'
		}
	},
	{
		id: 'typewriter',
		name: 'Classic typewriter',
		summary: 'Cream paper, serif type, ink blues and a ribbon-red accent.',
		uiFont: SERIF,
		dark: {
			workspace: '#181b20',
			surface: '#22262c',
			raised: '#2d323a',
			border: '#3c424b',
			text: '#ebe6da',
			muted: '#aaa497',
			accent: '#ec7a6b',
			onAccent: '#1d0d0a',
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
			focus: '#a1352a',
			page: '#fdfaf2',
			ink: '#24221f',
			pageMuted: '#6e665a'
		}
	},
	{
		id: 'minimal',
		name: 'Quiet and minimal',
		summary: 'Almost no chrome. Hairlines, muted greys and a single teal accent.',
		uiFont: SYSTEM,
		dark: {
			workspace: '#111213',
			surface: '#18191b',
			raised: '#222427',
			border: '#2c2f32',
			text: '#e4e5e7',
			muted: '#9b9ea3',
			accent: '#5cc2b4',
			onAccent: '#06201c',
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
			focus: '#1b6b62',
			page: '#ffffff',
			ink: '#1c1d1f',
			pageMuted: '#5f6266'
		}
	}
];

/** The look with this id, or undefined. */
export function mockupStyle(id: string): MockupStyle | undefined {
	return MOCKUP_STYLES.find((style) => style.id === id);
}

/** A palette as CSS custom properties, e.g. `--workspace: #151413; …`, for a style attribute. */
export function paletteCss(palette: Palette): string {
	return Object.entries(palette)
		.map(([name, value]) => `--${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: ${value}`)
		.join('; ');
}
