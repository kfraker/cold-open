import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { MOCKUP_STYLES, mockupStyle, paletteCss, type Palette } from './mockup-styles';

type Role = keyof Palette;

/** Every foreground the mockups draw on each background, with the WCAG 2.2 AA minimum. */
const PAIRS: [Role, Role[], number][] = [
	['text', ['workspace', 'surface', 'raised'], 4.5],
	['muted', ['workspace', 'surface', 'raised'], 4.5],
	['accent', ['surface', 'raised'], 4.5],
	['onAccent', ['accent'], 4.5],
	['ink', ['page'], 4.5],
	['pageMuted', ['page'], 4.5],
	// The focus ring and other non-text marks need 3:1 (WCAG 1.4.11).
	['focus', ['workspace', 'surface', 'raised'], 3]
];

describe('mockup styles', () => {
	for (const style of MOCKUP_STYLES) {
		for (const theme of ['light', 'dark'] as const) {
			it(`${style.name}, ${theme}: every colour pair meets WCAG 2.2 AA`, () => {
				const palette = style[theme];
				const failures = PAIRS.flatMap(([fg, backgrounds, minimum]) =>
					backgrounds
						.map((bg) => ({ bg, ratio: contrast(palette[fg], palette[bg]) }))
						.filter(({ ratio }) => ratio < minimum)
						.map(({ bg, ratio }) => `${fg} on ${bg}: ${ratio.toFixed(2)} < ${minimum}`)
				);
				expect(failures).toEqual([]);
			});
		}
	}

	it('lists the default, Typewriter, first', () => {
		expect(MOCKUP_STYLES[0]?.id).toBe('typewriter');
	});

	it('has unique ids', () => {
		const ids = MOCKUP_STYLES.map((style) => style.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('finds a style by id, and nothing for an unknown one', () => {
		expect(mockupStyle('studio')?.name).toBe('Studio');
		expect(mockupStyle('nope')).toBeUndefined();
	});

	it('turns a palette into CSS custom properties', () => {
		const css = paletteCss(mockupStyle('studio')!.dark);
		expect(css).toContain('--workspace: #151413');
		expect(css).toContain('--on-accent: #1a1408');
		expect(css).toContain('--page-muted: #6b655e');
	});
});
