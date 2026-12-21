// Story 1.3: your look follows your account. The first sign-in shows a welcome screen to choose a
// look; the look is saved to the account, so another device gets it, and Settings changes it there
// too. Each browser has its own new writer (settings.ts), deleted first so the sign-in is a first.
import type { Page } from '@playwright/test';
import postgres from 'postgres';
import { axeViolations, expect, test } from './fixtures';
import { signIn } from './google';
import { E2E_SETTINGS, newcomer, WRITER } from './settings';

/** Runs one statement on the tests' throwaway database. */
async function onDatabase(run: (sql: postgres.Sql) => Promise<unknown>) {
	const sql = postgres(E2E_SETTINGS.DATABASE_URL, { max: 1, onnotice: () => {} });
	try {
		await run(sql);
	} finally {
		await sql.end();
	}
}

const lookOf = (page: Page) => page.locator('html');

/**
 * Waits for a page to finish loading before leaving it: leaving while it still loads its scripts
 * makes WebKit report an error (found in story 0.5, and again here).
 */
const settle = (page: Page) => page.waitForLoadState('networkidle');

test(
	'I choose a look when I first sign in, and it follows me to my other devices',
	{ tag: '@F37' },
	async ({ page, browser }, testInfo) => {
		// Three sign-ins and two sign-outs across two browsers. Under the full suite's load, WebKit
		// took all of the usual 30 seconds, every step still moving (trace, PR #45), so it gets more.
		test.slow();
		const writer = newcomer(testInfo.project.name);
		await onDatabase((sql) => sql`delete from users where email = ${writer.email}`);
		const device = testInfo.project.use;

		await test.step('the first sign-in shows the welcome, then goes on to the page asked for', async () => {
			await signIn(page, writer, '/?from=bookmark');
			await expect(page).toHaveURL(/\/welcome\?returnTo=%2F%3Ffrom%3Dbookmark$/);
			await expect(page).toHaveTitle('Welcome · Cold Open');
			await expect(
				page.getByRole('heading', { level: 1, name: 'Welcome to Cold Open' })
			).toBeVisible();
			const looks = page.getByRole('group', { name: /Choose a look to write in/ });
			await expect(looks.getByRole('radio')).toHaveCount(7);
			await expect(looks.getByRole('radio', { name: 'Typewriter' })).toBeChecked();
			expect(await axeViolations(page)).toEqual([]);
			// Choosing a look turns the whole screen to it at once.
			await looks.getByText('Studio', { exact: true }).click();
			await expect(lookOf(page)).toHaveAttribute('data-look', 'studio');
			await page.getByRole('button', { name: 'Continue' }).click();
			await expect(page).toHaveURL(/:\d+\/\?from=bookmark$/);
			await expect(lookOf(page)).toHaveAttribute('data-look', 'studio');
		});

		// Another browser with none of this one's cookies: another device.
		const other = await (await browser.newContext({ ...device })).newPage();
		await test.step('another device skips the welcome and has the look from the server', async () => {
			await signIn(other, writer);
			await expect(other).toHaveURL(/:\d+\/$/);
			await expect(lookOf(other)).toHaveAttribute('data-look', 'studio');
			// Drawn on the server, so the first paint is already in the look.
			expect(await (await other.request.get('/')).text()).toContain('data-look="studio"');
		});

		await test.step('a look chosen in Settings is saved to the account', async () => {
			await settle(page);
			await page.goto('/mockups/studio');
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			await page.getByRole('button', { name: 'Settings' }).click();
			const saved = page.waitForResponse((r) => r.url().endsWith('/settings/look'));
			await page.getByRole('radio', { name: 'Noir' }).click();
			expect((await saved).status()).toBe(204);
			await settle(other);
			await other.reload();
			await expect(lookOf(other)).toHaveAttribute('data-look', 'noir');
		});

		// Found in review (PR #45): the other device, where the look wasn't chosen, showed an older
		// one on the sign-in page after signing out.
		await test.step('signed out on either device, the sign-in page keeps the look', async () => {
			for (const device of [other, page]) {
				await settle(device);
				await device.goto('/');
				// Tapped 80ms after the page opened, before it had started up, Sign out was cancelled by
				// a reload of the page (CI, iPhone, PR #47). Let the page start up first.
				await expect(device.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				await settle(device);
				await device.getByRole('button', { name: 'Sign out' }).click();
				await expect(device).toHaveURL(/\/sign-in$/);
				await expect(lookOf(device)).toHaveAttribute('data-look', 'noir');
			}
		});

		await test.step('a saved look that no longer exists shows as Typewriter', async () => {
			await onDatabase(
				(sql) => sql`update users set look = 'retired' where email = ${writer.email}`
			);
			// Signed out a moment ago, so the sign-in page may still be loading (CI, iPhone, PR #63).
			await settle(page);
			await signIn(page, writer);
			await expect(page).toHaveURL(/:\d+\/$/);
			await expect(lookOf(page)).toHaveAttribute('data-look', 'typewriter');
		});
		await other.context().close();
	}
);

test('the welcome screen is shown only once, and only to a signed-in writer', async ({ page }) => {
	// Signed out, it's the sign-in page first.
	await page.goto('/welcome');
	await expect(page).toHaveURL(/\/sign-in$/);
	// The test writer has chosen a look already (accounts.setup.ts), so it goes straight on.
	await signIn(page, WRITER);
	await settle(page);
	await page.goto('/welcome?returnTo=%2F%3Fx%3D1');
	await expect(page).toHaveURL(/:\d+\/\?x=1$/);
});

// Found in review (PR #45): anything but a form, such as JSON, was a server error.
test('saving a look from Settings refuses anything but a look, as a bad request', async ({
	page
}) => {
	await signIn(page, WRITER);
	await settle(page);
	const save = (options: Parameters<typeof page.request.post>[1]) =>
		page.request.post('/settings/look', {
			...options,
			headers: { origin: E2E_SETTINGS.BETTER_AUTH_URL }
		});
	expect((await save({ data: { look: 'noir' } })).status()).toBe(400);
	expect((await save({ form: { look: 'retired' } })).status()).toBe(400);
});
