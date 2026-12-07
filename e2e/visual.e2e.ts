// Story 1.1: visual snapshots of the app shell, on a desktop and both phone sizes, in both themes.
// A snapshot catches a change no other test looks for: a colour, a gap, a border.
//
// Screenshots differ between operating systems (fonts are drawn differently), so the reference
// images are the CI runner's (Linux), and these tests only run there. To make new reference images
// after an intended change, run the CI workflow by hand with "Update visual snapshots" ticked, check
// the images it uploads, and commit them (CONTRIBUTING.md, Writing tests).
import { expect, test } from './fixtures';

const SNAPSHOT_PROJECTS = ['chromium', 'pixel-7', 'iphone-14'];

for (const theme of ['light', 'dark'] as const) {
	test(`the app shell, ${theme}`, { tag: '@visual' }, async ({ page }, testInfo) => {
		test.skip(process.platform !== 'linux', 'Reference images are the CI runner’s (Linux)');
		test.skip(!SNAPSHOT_PROJECTS.includes(testInfo.project.name), 'A desktop and both phone sizes');
		await page.emulateMedia({ colorScheme: theme });
		await page.goto('/mockups/typewriter');
		await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
		// The script font has loaded, so the page is drawn in Courier Prime, not a fallback.
		await page.evaluate(() => document.fonts.ready);
		await expect(page).toHaveScreenshot(`app-shell-${theme}.png`, {
			animations: 'disabled',
			caret: 'hide',
			maxDiffPixelRatio: 0.01
		});
	});
}
