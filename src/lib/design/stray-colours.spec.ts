import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The design system's rule: colours come from the look's tokens (looks.css) or the shared ones
// (base.css), never written into a page or component. A colour written anywhere else would be the
// same in all seven looks and both themes, and the contrast test wouldn't see it.

const SRC = fileURLToPath(new URL('../../', import.meta.url));

/** Files allowed their own colours, and why. */
const ALLOWED = new Map([
	['lib/design/looks.css', 'the looks themselves, generated from looks.ts'],
	['lib/design/base.css', 'the shared shadow and backdrop tokens'],
	[
		'lib/components/GoogleButton.svelte',
		"Google's own sign-in button colours and logo, which its branding rules require"
	],
	['routes/bench/typing/+page.svelte', 'a test page for the typing benchmark, not part of the app']
]);

/** A hex colour, or an rgb(), hsl() or similar colour function. */
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i;

function styleFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return styleFiles(path);
		return /\.(svelte|css)$/.test(entry.name) ? [path] : [];
	});
}

describe('colours', () => {
	it('come only from the design tokens', () => {
		const stray = styleFiles(SRC).flatMap((path) => {
			const file = relative(SRC, path).split(sep).join('/');
			if (ALLOWED.has(file)) return [];
			return (
				readFileSync(path, 'utf8')
					.split('\n')
					.map((line, i) => ({ line: line.trim(), at: `${file}:${i + 1}` }))
					// A mask uses only the alpha of its colour, so the colour itself never shows.
					.filter(({ line }) => COLOUR.test(line) && !line.startsWith('mask-image:'))
					.map(({ line, at }) => `${at}: ${line}`)
			);
		});
		expect(stray).toEqual([]);
	});

	it('allows only files that still exist', () => {
		const missing = [...ALLOWED.keys()].filter((file) => !existsSync(join(SRC, file)));
		expect(missing).toEqual([]);
	});

	it('the check finds a written colour', () => {
		for (const sample of [
			'color: #fff;',
			'background: #1a2b3c;',
			'fill: rgb(0 0 0);',
			'oklch(70% 0.1 200)'
		]) {
			expect(COLOUR.test(sample), sample).toBe(true);
		}
		for (const sample of ['color: var(--text);', 'href="#scene-14"', 'id="scene-15"']) {
			expect(COLOUR.test(sample), sample).toBe(false);
		}
	});
});
