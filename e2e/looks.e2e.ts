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
	// Signed out, every private page sends the browser to the sign-in page (story 1.2), so the
	// not-found page is reached through a public one.
	['the sign-in page', '/sign-in'],
	['the not-found page', '/mockups/no-such-look']
] as const) {
	test.describe(name, () => {
		if (path !== '/sign-in')
			test.use({ expectedProblems: [/^HTTP 404: .*\/mockups\/no-such-look$/] });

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

		// base.css removes the browser's default body margin, so each page sets its own.
		test('keeps its text away from the edge of the window', async ({ page }) => {
			await page.goto(path);
			const heading = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
			expect(heading.x).toBeGreaterThanOrEqual(16);
		});
	});
}
