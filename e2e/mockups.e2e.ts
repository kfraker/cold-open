// Story 0.10: the design mockups. Each look works in both themes on every browser and phone, passes
// the accessibility check in both, and its side panels open and close (as drawers on phones).
import { MOCKUP_STYLES } from '../src/lib/design/mockup-styles.ts';
import { axeViolations, expect, test } from './fixtures';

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
		await page.goto(`/mockups/${style.id}?theme=dark`);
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
	await page.goto('/mockups/studio?theme=light');
	await page.getByRole('link', { name: 'Quiet and minimal' }).click();
	await expect(page).toHaveURL(/\/mockups\/minimal\?theme=light$/);
	await expect(page.getByTestId('mockup')).toHaveAttribute('data-theme', 'light');
});

test('the side panels open and close', async ({ page, isMobile }) => {
	await page.goto('/mockups/studio');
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
