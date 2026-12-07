// Story 0.10: the design tokens reach every page. Until a writer chooses a look, a page has the
// default one, in the device's theme, and passes the accessibility check in both themes.
import { DEFAULT_LOOK, findLook } from '../src/lib/design/looks.ts';
import { axeViolations, expect, test } from './fixtures';

/** A `#rrggbb` colour as the browser reports it, `rgb(r, g, b)`. */
const rgb = (hex: string) =>
	`rgb(${hex
		.match(/\w\w/g)!
		.map((h) => parseInt(h, 16))
		.join(', ')})`;

for (const [name, path] of [
	['the home page', '/'],
	['the not-found page', '/no-such-page']
] as const) {
	test.describe(name, () => {
		if (path !== '/') test.use({ expectedProblems: [/^HTTP 404: .*\/no-such-page$/] });

		test("has the default look in the device's theme", async ({ page }) => {
			const look = findLook(DEFAULT_LOOK)!;
			for (const theme of ['dark', 'light'] as const) {
				await page.emulateMedia({ colorScheme: theme });
				await page.goto(path);
				const body = page.locator('body');
				await expect(body, theme).toHaveCSS('background-color', rgb(look[theme].workspace));
				await expect(body, theme).toHaveCSS('color', rgb(look[theme].text));
				expect(await axeViolations(page), theme).toEqual([]);
			}
		});
	});
}
