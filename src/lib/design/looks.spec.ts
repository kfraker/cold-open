import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { DEFAULT_LOOK, LOOKS, SANDBOX, findLook, looksCss, type Palette } from './looks';

type Role = keyof Palette;

/** Every foreground the app draws on each background, with the WCAG 2.2 AA minimum. */
const PAIRS: [Role, Role[], number][] = [
	['text', ['workspace', 'surface', 'raised'], 4.5],
	['muted', ['workspace', 'surface', 'raised'], 4.5],
	['accent', ['surface', 'raised'], 4.5],
	['onAccent', ['accent'], 4.5],
	['danger', ['workspace', 'surface', 'raised'], 4.5],
	['onDanger', ['danger'], 4.5],
	['ink', ['page'], 4.5],
	['pageMuted', ['page'], 4.5],
	// The focus ring and other non-text marks need 3:1 (WCAG 1.4.11).
	['focus', ['workspace', 'surface', 'raised'], 3]
];

describe('looks', () => {
	for (const look of LOOKS) {
		for (const theme of ['light', 'dark'] as const) {
			it(`${look.name}, ${theme}: every colour pair meets WCAG 2.2 AA`, () => {
				const palette = look[theme];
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

	it('the SANDBOX badge meets WCAG 2.2 AA', () => {
		expect(contrast(SANDBOX.text, SANDBOX.background)).toBeGreaterThanOrEqual(4.5);
	});

	it('lists the default, Typewriter, first', () => {
		expect(DEFAULT_LOOK).toBe('typewriter');
		expect(LOOKS[0]?.id).toBe(DEFAULT_LOOK);
	});

	it('gives every page the default look', () => {
		const html = readFileSync(new URL('../../app.html', import.meta.url), 'utf8');
		expect(html).toContain(`<html lang="en" data-look="${DEFAULT_LOOK}">`);
	});

	it('has unique ids', () => {
		const ids = LOOKS.map((look) => look.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('finds a look by id, and nothing for an unknown one', () => {
		expect(findLook('studio')?.name).toBe('Studio');
		expect(findLook('nope')).toBeUndefined();
	});
});

describe('looks.css', () => {
	it('is up to date with the palettes (run npm run design:looks if not)', () => {
		const file = readFileSync(new URL('./looks.css', import.meta.url), 'utf8');
		expect(file.replace(/\r\n/g, '\n')).toBe(looksCss());
	});

	it('names each colour as a CSS custom property, for both themes', () => {
		const css = looksCss();
		expect(css).toContain(
			`:root {\n\t--sandbox: ${SANDBOX.background};\n\t--on-sandbox: ${SANDBOX.text};\n}`
		);
		expect(css).toContain("[data-look='studio'] {\n\tcolor-scheme: dark;\n\t--workspace: #151413;");
		expect(css).toContain('\t--on-accent: #1a1408;');
		expect(css).toContain('\t--page-muted: #6b655e;');
		// Light follows the device unless the page says dark, and always when it says light.
		expect(css).toContain(
			"@media (prefers-color-scheme: light) {\n\t[data-look='studio']:not([data-theme='dark']) {\n\t\tcolor-scheme: light;\n\t\t--workspace: #ddd7cf;"
		);
		expect(css).toContain(
			"[data-look='studio'][data-theme='light'] {\n\tcolor-scheme: light;\n\t--workspace: #ddd7cf;"
		);
	});
});
