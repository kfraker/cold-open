// Story 1.1: the app shell. The writer's theme, side panels and look are remembered on the device,
// drawn right from the first paint, and the look applies to every page. The mockup is the shell's
// first page; the editor and project list come later.
import { findLook } from '../src/lib/design/looks.ts';
import { axeViolations, expect, test } from './fixtures';
import type { Page } from '@playwright/test';

/** A `#rrggbb` colour as the browser reports it, `rgb(r, g, b)`. */
const rgb = (hex: string) =>
	`rgb(${hex
		.match(/\w\w/g)!
		.map((h) => parseInt(h, 16))
		.join(', ')})`;

async function openShell(page: Page, url = '/mockups/typewriter') {
	await page.goto(url);
	await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
}

/** The Settings menu, apart from the Help menu beside it (story 2.4). */
const settingsMenu = (page: Page) =>
	page.locator('.menu').filter({ has: page.getByRole('radio', { name: 'Golden hour' }) });

/**
 * Story 2.4: the Help menu fits on the screen, and so does the keyboard shortcuts dialog it opens,
 * which closes back to Help. Phones have no room for Help in the top bar, and its shortcuts need a
 * keyboard, so it's hidden there (owner's choice), but ? still opens the dialog.
 */
async function expectHelpFits(page: Page, phone: boolean) {
	const help = page.getByRole('button', { name: 'Help' });
	if (phone) {
		await expect(help).toBeHidden();
		await page.keyboard.press('?');
	} else {
		await help.click();
		const item = page.getByRole('button', { name: 'Keyboard shortcuts' });
		await expect(page.locator('.menu').filter({ has: item })).toBeInViewport({ ratio: 1 });
		await item.click();
	}
	const sheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	await expect(sheet).toBeVisible();
	const box = (await sheet.boundingBox())!;
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
	expect(await axeViolations(page)).toEqual([]);
	await sheet.getByRole('button', { name: 'Close' }).click();
	await expect(sheet).toBeHidden();
	if (!phone) await expect(help).toBeFocused();
}

test(
	'the theme and side panels are as I left them',
	{ tag: '@F36' },
	async ({ page, isMobile }) => {
		await openShell(page);
		const shell = page.getByTestId('app-shell');
		const navigator = page.getByRole('complementary', { name: 'Navigator' });
		const details = page.getByRole('complementary', { name: 'Details' });

		// Test browsers start light. The toggle switches to dark, and that sticks.
		await page.getByRole('button', { name: 'Switch to dark theme' }).click();
		await expect(shell).toHaveAttribute('data-theme', 'dark');
		if (isMobile) {
			// On a phone the panels are drawers: each opens over the page by touch and closes again.
			for (const [name, panel] of [
				['Navigator', navigator],
				['Details', details]
			] as const) {
				await page.getByRole('button', { name }).tap();
				await expect(panel).toBeVisible();
				await page.keyboard.press('Escape');
				await expect(panel).toBeHidden();
			}
			// Left open, a drawer doesn't come back after a reload: the page is never covered.
			await page.getByRole('button', { name: 'Navigator' }).tap();
			await expect(navigator).toBeVisible();
		} else {
			await page.getByRole('button', { name: 'Navigator' }).click();
			await page.getByRole('button', { name: 'Details' }).click();
			await expect(navigator).toBeHidden();
			await expect(details).toBeHidden();
		}

		await page.reload();
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
		await expect(shell).toHaveClass(/\bready\b/);
		await expect(page.getByTestId('theme-toggle')).toHaveAccessibleName('Switch to light theme');
		await expect(navigator).toBeHidden();
		await expect(details).toBeHidden();
		await page.getByRole('button', { name: 'Navigator' }).click();
		await expect(navigator).toBeVisible();
	}
);

test('Settings changes the look of every page, and remembers it', async ({ page }) => {
	await openShell(page);
	const settings = page.getByRole('button', { name: 'Settings' });
	await settings.click();
	await expect(settings).toHaveAttribute('aria-expanded', 'true');
	// The menu passes the accessibility check while it's open.
	await expect(page.getByRole('radio', { name: 'Typewriter' })).toBeChecked();
	await page.getByRole('radio', { name: 'Library' }).click();
	// The mockup moves to the chosen look's page, with the menu still open to compare looks.
	await expect(page).toHaveURL(/\/mockups\/library$/);
	await expect(settings).toHaveAttribute('aria-expanded', 'true');
	await page.getByRole('radio', { name: 'Dark' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

	// Another page is in the chosen look and theme, straight from the server.
	await page.goto('/');
	const library = findLook('library')!.dark;
	await expect(page.locator('html')).toHaveAttribute('data-look', 'library');
	await expect(page.locator('body')).toHaveCSS('background-color', rgb(library.workspace));
	// Leaving before the page has started up cancels its startup script, and Firefox reports that
	// as an error. It failed this way in CI, where the runner is slower.
	await page.waitForLoadState('networkidle');

	// System goes back to following the device.
	await openShell(page);
	await page.getByRole('button', { name: 'Settings' }).click();
	await page.getByRole('radio', { name: 'System' }).click();
	await expect(page.locator('html')).not.toHaveAttribute('data-theme');
});

test('Settings works from the keyboard', async ({ page, isMobile }) => {
	test.skip(isMobile, 'Phones have no keyboard');
	await openShell(page);
	const settings = page.getByRole('button', { name: 'Settings' });
	await settings.focus();
	await page.keyboard.press('Enter');
	// Focus starts on the chosen look; arrow keys choose the next one.
	await expect(page.getByRole('radio', { name: 'Typewriter' })).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(page).toHaveURL(/\/mockups\/studio$/);
	// Still in the menu, so the next arrow previews the next look.
	await expect(page.getByRole('radio', { name: 'Studio' })).toBeFocused();
	// Escape closes the menu and puts focus back on its button.
	await page.keyboard.press('Escape');
	await expect(settings).toBeFocused();
	await expect(settings).toHaveAttribute('aria-expanded', 'false');
});

test('the Settings menu fits on a phone screen', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'For phones');
	await openShell(page);
	await page.getByRole('button', { name: 'Settings' }).click();
	await expect(settingsMenu(page)).toBeInViewport({ ratio: 1 });
	await page.getByRole('radio', { name: 'Golden hour' }).click();
	await expect(page).toHaveURL(/\/mockups\/golden-hour$/);
});

// It used to line up with the Settings button's right edge, so on phones narrower than the test
// devices its left side ran off the screen.
for (const width of [320, 375]) {
	test(`the Settings menu fits on a ${width}px phone screen`, async ({ page, isMobile }) => {
		test.skip(isMobile, 'Phone projects have their own widths; this sets narrower ones');
		await page.setViewportSize({ width, height: 640 });
		await openShell(page);
		await page.getByRole('button', { name: 'Settings' }).click();
		await expect(settingsMenu(page)).toBeInViewport({ ratio: 1 });
		await page.keyboard.press('Escape');
		await expectHelpFits(page, true);
	});
}

test('the Help menu and keyboard shortcuts fit on the screen', async ({ page, isMobile }) => {
	await openShell(page);
	// With Help in the top bar, a phone's title ran under the save status.
	const title = (await page.getByRole('heading', { name: 'Low Tide' }).boundingBox())!;
	const status = (await page.getByTestId('save-status').boundingBox())!;
	expect(title.x + title.width).toBeLessThanOrEqual(status.x);
	await expectHelpFits(page, !!isMobile);
});

// Each look used to add a history entry, so leaving after previewing them took one Back per look.
test('previewing looks takes one Back to leave', async ({ page }) => {
	await page.goto('/sign-in');
	// Starting up, the page also preloads the error page's files. Leaving while they load makes
	// WebKit report "Unable to preload CSS", so let them finish first.
	await page.waitForLoadState('networkidle');
	await openShell(page);
	await page.getByRole('button', { name: 'Settings' }).click();
	await page.getByRole('radio', { name: 'Studio' }).click();
	await expect(page).toHaveURL(/\/mockups\/studio$/);
	await page.getByRole('radio', { name: 'Library' }).click();
	await expect(page).toHaveURL(/\/mockups\/library$/);
	await page.goBack();
	await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe('before the page script runs', () => {
	// axe needs scripts; the same pages pass it in the tests above. Chromium reports its blocked
	// script preloads as failed requests.
	test.use({
		javaScriptEnabled: false,
		axe: false,
		expectedProblems: [/^Request failed: .*\/_app\/immutable\/.*\.js \(csp\)$/]
	});

	test('the first paint is already in the chosen look and theme', async ({ page }) => {
		await page.context().addCookies(
			['look=noir', 'theme=light'].map((pair) => {
				const [name, value] = pair.split('=') as [string, string];
				return { name, value, url: 'http://127.0.0.1:4173' };
			})
		);
		await page.goto('/');
		const noir = findLook('noir')!.light;
		await expect(page.locator('html')).toHaveAttribute('data-look', 'noir');
		await expect(page.locator('body')).toHaveCSS('background-color', rgb(noir.workspace));
	});

	test('collapsed panels stay collapsed from the first paint', async ({ page, isMobile }) => {
		test.skip(isMobile, 'Phones start with both panels closed');
		await page
			.context()
			.addCookies([{ name: 'panel-navigator', value: 'closed', url: 'http://127.0.0.1:4173' }]);
		await page.goto('/mockups/typewriter');
		await expect(page.locator('#navigator')).toBeHidden();
		await expect(page.locator('#details')).toBeVisible();
	});
});
