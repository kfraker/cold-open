// Story 1.2: sign in with Google, allow-list only. Google itself is faked (fake-google.ts); the
// rest is the real sign-in, against a real Postgres in CI. A real Google sign-in is checked by
// hand on the preview.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { pickGoogleAccount, signIn, signInWithoutBrowser } from './google';
import { STRANGER, WRITER } from './settings';

const signedInAs = (account: { name: string; email: string }) =>
	`Signed in as ${account.name} (${account.email}).`;

/**
 * Waits for a page to finish loading before leaving it. On every page, SvelteKit also preloads
 * the error page's files, and leaving while they load makes Firefox and WebKit report "Unable to
 * preload CSS" (found in story 0.5, and again here).
 */
const settle = (page: Page) => page.waitForLoadState('networkidle');

test(
	'I sign in with an allowed Google account and land on my projects',
	{ tag: '@F01' },
	async ({ page }) => {
		await pickGoogleAccount(page, WRITER);
		await page.goto('/');
		// Signed out, the app sends me to the sign-in page: a title page.
		await expect(page).toHaveURL(/\/sign-in$/);
		await expect(page).toHaveTitle('Sign in · Cold Open');
		await expect(page.getByRole('heading', { level: 1, name: 'Cold Open' })).toBeVisible();
		await page.getByRole('button', { name: 'Sign in with Google' }).click();
		await expect(page).toHaveURL(/:\d+\/$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Your projects' })).toBeVisible();
		await expect(page.getByTestId('signed-in-as')).toHaveText(signedInAs(WRITER));
		// The sign-in page is no use once signed in.
		await settle(page);
		await page.goto('/sign-in');
		await expect(page).toHaveURL(/:\d+\/$/);
	}
);

// Found on the preview: the page's margins were percentages, which CSS takes from the whole
// window's width, not the page's. On a wide screen they outgrew the page and squeezed the title
// to one word a line.
test('the title page keeps its own margins on a wide screen', async ({ page, isMobile }) => {
	test.skip(isMobile, 'a phone screen is never wider than the page');
	for (const width of [1280, 1920, 2560]) {
		await page.setViewportSize({ width, height: 1200 });
		await page.goto('/sign-in');
		const sheet = (await page.getByRole('article').boundingBox())!;
		const title = (await page.locator('.title-block').boundingBox())!;
		// The margins are 12.5% of the page's width on each side.
		expect(title.width, `${width}px window`).toBeCloseTo(sheet.width * 0.75, -1);
		expect(title.x - sheet.x, `${width}px window`).toBeCloseTo(sheet.width * 0.125, -1);
	}
});

// Found on the preview: the page's wider left margin (a printed page's binding margin) put the
// title off the page's middle, and the button sat bottom left. The owner chose to centre both.
test('the title and the sign-in button are centred on the page', async ({ page }) => {
	await page.goto('/sign-in');
	const sheet = (await page.getByRole('article').boundingBox())!;
	const middle = (box: { x: number; width: number }) => box.x + box.width / 2;
	const heading = page.getByRole('heading', { name: 'Cold Open' });
	const button = page.getByRole('button', { name: 'Sign in with Google' });
	for (const [name, part] of [
		['title', heading],
		['button', button]
	] as const) {
		const box = (await part.boundingBox())!;
		expect(Math.abs(middle(box) - middle(sheet)), name).toBeLessThan(2);
	}
});

test('signing in brings me back to the page I asked for', async ({ page }) => {
	await signIn(page, WRITER, '/?from=bookmark');
	await expect(page).toHaveURL(/:\d+\/\?from=bookmark$/);
	await expect(page.getByTestId('signed-in-as')).toHaveText(signedInAs(WRITER));
	// Found in review: a sign-in page left open in another tab, once signed in, still goes on to
	// the page it was for, not the project list.
	await settle(page);
	await page.goto(`/sign-in?returnTo=${encodeURIComponent('/?from=other-tab')}`);
	await expect(page).toHaveURL(/:\d+\/\?from=other-tab$/);
});

// The second is one the code review found: tidied up, it becomes `//evil.example`.
for (const returnTo of ['https://evil.example/', '/.//evil.example']) {
	test(`signing in never sends me to another site: returnTo=${returnTo}`, async ({ page }) => {
		await pickGoogleAccount(page, WRITER);
		await page.goto(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
		await page.getByRole('button', { name: 'Sign in with Google' }).click();
		await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:4173\/$/);
	});
}

test(
	"I'm refused with an account that isn't on the allow-list",
	{ tag: '@F02' },
	async ({ page, context }) => {
		await pickGoogleAccount(page, STRANGER);
		await page.goto('/sign-in');
		await page.getByRole('button', { name: 'Sign in with Google' }).click();
		await expect(page).toHaveURL(/\/sign-in\?error=not_allowed/);
		await expect(page.getByRole('alert')).toHaveText("This account doesn't have access.");
		expect((await context.cookies()).map((c) => c.name)).not.toContainEqual(
			expect.stringContaining('session_token')
		);
		// Still signed out.
		await settle(page);
		await page.goto('/');
		await expect(page).toHaveURL(/\/sign-in$/);
	}
);

test(
	'I sign out, and the old session no longer works',
	{ tag: '@F03' },
	async ({ page, context }) => {
		await signIn(page, WRITER);
		const session = (await context.cookies()).filter((c) => c.name.includes('session_token'));
		expect(session).toHaveLength(1);

		// Tapped before the page has started up, Sign out can be cancelled by a reload of the page
		// (welcome.e2e.ts, CI, PR #47), so let it start up first.
		await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
		await settle(page);
		await page.getByRole('button', { name: 'Sign out' }).click();
		await expect(page).toHaveURL(/\/sign-in$/);
		await settle(page);
		await page.goto('/');
		await expect(page).toHaveURL(/\/sign-in$/);

		// A copy of the old cookie is refused too: signing out ended the session on the server.
		await context.addCookies(session);
		await settle(page);
		await page.goto('/');
		await expect(page).toHaveURL(/\/sign-in$/);
	}
);

// These check the server's answers rather than a page, so they run once, not per browser.
test.describe('the server', () => {
	test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'runs once');

	test('answers "not found" for every sign-in address but Google\'s return', async ({
		request
	}) => {
		for (const path of [
			'/api/auth/sign-up/email',
			'/api/auth/sign-in/email',
			'/api/auth/delete-user',
			'/api/auth/get-session',
			'/api/auth/list-accounts',
			'/api/auth/update-user'
		]) {
			const response = await request.post(path, { data: {}, maxRedirects: 0 });
			expect(response.status(), path).toBe(404);
			expect(await response.text(), path).toBe('Not found');
		}
	});

	test('sets a session cookie that is HttpOnly and SameSite=Lax', async ({ request }) => {
		// Checked on what the server sends: WebKit hides the cookies a redirect sets from tests.
		const finished = await signInWithoutBrowser(request, WRITER);
		const cookie = finished
			.headersArray()
			.filter((h) => h.name.toLowerCase() === 'set-cookie')
			.map((h) => h.value)
			.find((v) => v.startsWith('better-auth.session_token='));
		expect(cookie).toMatch(/; HttpOnly/i);
		expect(cookie).toMatch(/; SameSite=Lax/i);
		// Secure too wherever the app is on https, which the tests' local address isn't
		// (src/lib/server/auth.spec.ts checks it).
	});

	// Sign-in only works on the app's own address, where Google sends the writer back to.
	test("moves the sign-in page to the app's own address", async ({ request }) => {
		const response = await request.get('/sign-in?returnTo=%2Fprojects', {
			headers: { host: 'localhost:4173' },
			maxRedirects: 0
		});
		expect(response.status()).toBe(303);
		expect(response.headers().location).toBe('http://127.0.0.1:4173/sign-in?returnTo=%2Fprojects');
	});

	test('refuses a sign-out posted from another site', async ({ request }) => {
		const response = await request.post('/sign-out', {
			headers: { origin: 'https://evil.example' },
			form: {},
			maxRedirects: 0
		});
		expect(response.status()).toBe(403);
	});

	test('sends a signed-out visitor to the sign-in page from any private page', async ({
		request
	}) => {
		for (const path of ['/', '/projects/some-project', '/sign-out']) {
			const response = await request.get(path, { maxRedirects: 0 });
			expect(response.status(), path).toBe(303);
			expect(response.headers().location, path).toMatch(/^\/sign-in(\?returnTo=|$)/);
		}
	});
});
