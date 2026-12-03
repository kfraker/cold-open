// Story 0.10: the design mockups. Each look works in both themes on every browser and phone, passes
// the accessibility check in both, and its side panels open and close (as drawers on phones).
import { MOCKUP_STYLES } from '../src/lib/design/mockup-styles.ts';
import { axeViolations, expect, test } from './fixtures';
import type { Page } from '@playwright/test';

/** Opens a mockup and waits until its script runs, so clicks and keys reach the page's code. */
async function openMockup(page: Page, url: string) {
	await page.goto(url);
	await expect(page.getByTestId('mockup')).toHaveClass(/\bready\b/);
}

test('the mockup index links to every look', async ({ page }) => {
	await page.goto('/mockups');
	for (const style of MOCKUP_STYLES) {
		await expect(page.getByRole('link', { name: style.name })).toBeVisible();
	}
});

test.describe('an unknown look', () => {
	test.use({ expectedProblems: [/^HTTP 404: .*\/mockups\/nope$/] });

	test('answers "not found"', async ({ page }) => {
		const response = await page.goto('/mockups/nope');
		expect(response?.status()).toBe(404);
		// The app's own error page, with a title (the built-in one had none).
		await expect(page).toHaveTitle('Page not found · Cold Open');
		await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
	});
});

for (const style of MOCKUP_STYLES) {
	test(`${style.name}: both themes pass the accessibility check`, async ({ page }) => {
		await openMockup(page, `/mockups/${style.id}?theme=dark`);
		const mockup = page.getByTestId('mockup');
		await expect(mockup).toHaveAttribute('data-theme', 'dark');
		await expect(page.getByRole('heading', { level: 1, name: 'Low Tide' })).toBeVisible();
		await expect(page.getByRole('article', { name: 'Script, page 12' })).toContainText(
			"INT. HARBOR MASTER'S OFFICE - NIGHT"
		);
		expect(await axeViolations(page), 'Dark theme').toEqual([]);

		await page.getByRole('button', { name: 'Switch to light theme' }).click();
		await expect(mockup).toHaveAttribute('data-theme', 'light');
		// The fixture checks the light theme when the test ends.
	});
}

test('switching looks keeps the theme', async ({ page }) => {
	await openMockup(page, '/mockups/studio?theme=light');
	await page.getByRole('link', { name: 'Quiet and minimal' }).click();
	await expect(page).toHaveURL(/\/mockups\/minimal\?theme=light$/);
	await expect(page.getByTestId('mockup')).toHaveAttribute('data-theme', 'light');
});

test('the side panels open and close', async ({ page, isMobile }) => {
	await openMockup(page, '/mockups/studio');
	const navButton = page.getByRole('button', { name: 'Navigator' });
	const navigator = page.getByRole('complementary', { name: 'Navigator' });
	const details = page.getByRole('complementary', { name: 'Details' });

	if (isMobile) {
		// Phones: both panels start closed and open as drawers, one at a time.
		await expect(navigator).toBeHidden();
		await expect(details).toBeHidden();
		await navButton.click();
		await expect(navigator).toBeVisible();
		await expect(navButton).toHaveAttribute('aria-expanded', 'true');
		await page.getByRole('button', { name: 'Details' }).click();
		await expect(details).toBeVisible();
		await expect(navigator).toBeHidden();
		await page.keyboard.press('Escape');
		await expect(details).toBeHidden();
		// The phone element bar replaces the toolbar's element picker.
		const bar = page.getByRole('group', { name: 'Element' });
		await bar.getByRole('button', { name: 'Action' }).click();
		await expect(bar.getByRole('button', { name: 'Action' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
	} else {
		// Desktop: both panels start open and collapse.
		await expect(navigator).toBeVisible();
		await expect(details).toBeVisible();
		await navButton.click();
		await expect(navigator).toBeHidden();
		await expect(navButton).toHaveAttribute('aria-expanded', 'false');
		await navButton.click();
		await expect(navigator).toBeVisible();
	}

	await navButton.click();
	if (!isMobile) await navButton.click();
	await navigator.getByRole('button', { name: 'Characters' }).click();
	await expect(navigator).toContainText('Teddy Voss');
});

test('the theme survives a reload and the back button', async ({ page }) => {
	await openMockup(page, '/mockups/studio?theme=dark');
	const mockup = page.getByTestId('mockup');
	await page.getByRole('link', { name: 'Quiet and minimal' }).click();
	await expect(page).toHaveURL(/\/mockups\/minimal\?theme=dark$/);
	await page.getByRole('button', { name: 'Switch to light theme' }).click();
	await expect(page).toHaveURL(/\/mockups\/minimal\?theme=light$/);
	await page.reload();
	await expect(mockup).toHaveClass(/\bready\b/);
	await expect(mockup).toHaveAttribute('data-theme', 'light');
	// Back to the first look, whose URL still says dark.
	await page.goBack();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=dark$/);
	await expect(mockup).toHaveAttribute('data-theme', 'dark');
});

test('Back after the theme toggle shows the theme in the address', async ({ page, isMobile }) => {
	const mockup = page.getByTestId('mockup');
	// Toggle, go to another look, come back: no reload in between.
	await openMockup(page, '/mockups/studio?theme=dark');
	await page.getByRole('button', { name: 'Switch to light theme' }).click();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=light$/);
	await page.getByRole('link', { name: 'Quiet and minimal' }).click();
	await expect(page).toHaveURL(/\/mockups\/minimal\?theme=light$/);
	await page.goBack();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=light$/);
	await expect(mockup).toHaveAttribute('data-theme', 'light');

	// Jump to a scene, toggle, go back over the jump.
	await openMockup(page, '/mockups/studio?theme=dark');
	if (isMobile) await page.getByRole('button', { name: 'Navigator' }).click();
	await page
		.locator('#navigator')
		.getByRole('link', { name: /EXT\. BREAKWATER/ })
		.click();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=dark#scene-15$/);
	await page.getByRole('button', { name: 'Switch to light theme' }).click();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=light#scene-15$/);
	await page.goBack();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=dark$/);
	await expect(mockup).toHaveAttribute('data-theme', 'dark');
});

test.describe('on a device set to light', () => {
	test.use({ colorScheme: 'light' });

	test('an unrecognised theme in the URL follows the device', async ({ page }) => {
		await openMockup(page, '/mockups/minimal?theme=Light');
		await expect(page.getByTestId('mockup')).toHaveAttribute('data-theme', 'light');
	});

	test.describe('before the page script runs', () => {
		// axe needs the page to run scripts; the same page passes it in the tests above. Chromium
		// reports its blocked script preloads as failed requests.
		test.use({
			javaScriptEnabled: false,
			axe: false,
			expectedProblems: [/^Request failed: .*\/_app\/immutable\/.*\.js \(csp\)$/]
		});

		test('the first paint already has the right theme and layout', async ({ page, isMobile }) => {
			await page.goto('/mockups/studio');
			const studio = MOCKUP_STYLES[0];
			const workspace = studio.light.workspace.match(/\w\w/g)!.map((h) => parseInt(h, 16));
			await expect(page.getByTestId('mockup')).toHaveCSS(
				'background-color',
				`rgb(${workspace.join(', ')})`
			);
			// Phones never flash the desktop panels.
			const panels = page.locator('aside');
			if (isMobile) await expect(panels).toHaveCount(2, { timeout: 0 });
			for (const panel of await panels.all()) {
				if (isMobile) await expect(panel).toBeHidden();
				else await expect(panel).toBeVisible();
			}
			// The device's theme isn't known here, so nothing claims one.
			await expect(page.getByTestId('mockup')).not.toHaveAttribute('data-theme');
			await expect(page.getByTestId('theme-toggle')).toHaveAccessibleName('Switch theme');
			await expect(page.getByRole('link', { name: 'Quiet and minimal' })).toHaveAttribute(
				'href',
				/\/mockups\/minimal$/
			);
		});
	});
});

test('phone drawers stay in view, take focus and give it back', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'Drawers are for phones and narrow windows');
	await openMockup(page, '/mockups/studio');
	const navButton = page.getByRole('button', { name: 'Navigator' });
	const navigator = page.locator('#navigator');

	// Scrolled to the end of the script, the drawer still opens in view.
	await page.locator('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));
	await navButton.click();
	await expect(navigator).toBeFocused();
	await expect(navigator.getByRole('button', { name: 'Scenes' })).toBeInViewport();
	// Everything behind the drawer is out of reach except the two panel buttons.
	for (const behind of ['main', 'nav.switcher', '.element-picker', '[data-testid="theme-toggle"]'])
		await expect(page.locator(behind)).toHaveAttribute('inert', '');
	// The device switching theme (test browsers start light) leaves the drawer open.
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(page.getByTestId('mockup')).toHaveAttribute('data-theme', 'dark');
	await expect(navigator).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(navigator).toBeHidden();
	await expect(navButton).toBeFocused();

	// Scenes off the mockup page aren't links; one that is closes the drawer and focuses the scene.
	await navButton.click();
	await expect(navigator.getByRole('link', { name: /EXT\. FISH MARKET/ })).toHaveCount(0);
	await navigator.getByRole('link', { name: /EXT\. BREAKWATER/ }).click();
	await expect(navigator).toBeHidden();
	await expect(page.locator('main')).not.toHaveAttribute('inert');
	await expect(page.locator('#scene-15')).toBeFocused();

	// Opening a scene in a new tab leaves this one as it was.
	await navButton.click();
	await navigator
		.getByRole('link', { name: /EXT\. BREAKWATER/ })
		.click({ modifiers: ['ControlOrMeta'] });
	await expect(navigator).toBeVisible();
});

test('a drawer opened from the keyboard shows where focus is', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'Drawers are for phones and narrow windows');
	await openMockup(page, '/mockups/studio');
	await page.getByRole('button', { name: 'Navigator' }).focus();
	await page.keyboard.press('Enter');
	const navigator = page.locator('#navigator');
	await expect(navigator).toBeFocused();
	await expect(navigator).toHaveCSS('outline-style', 'solid');
});

test('the theme toggle keeps the scene in the address', async ({ page }) => {
	await openMockup(page, '/mockups/studio?theme=dark#scene-15');
	await page.getByRole('button', { name: 'Switch to light theme' }).click();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=light#scene-15$/);
});

// A regression check: the summary line is hidden on short screens.
test('a phone held sideways still has room for the script', async ({ page }) => {
	await page.setViewportSize({ width: 740, height: 360 });
	await openMockup(page, '/mockups/studio');
	const script = await page.locator('main').boundingBox();
	expect(script!.height).toBeGreaterThanOrEqual(150);
});
