// Proves the checks every browser test relies on: each one must catch the problem it's for.
// Most use Playwright's plain `test`, so the checks can be observed without failing the test.
import { expect, test } from '@playwright/test';
import { axeViolations, test as appTest, watchPage } from './fixtures';

test('a JavaScript error is caught', async ({ page }) => {
	const problems = watchPage(page);
	await page.goto('/');
	await Promise.all([
		page.waitForEvent('pageerror'),
		page.evaluate(() =>
			setTimeout(() => {
				throw new Error('deliberate');
			})
		)
	]);
	expect(problems).toContain('JavaScript error: deliberate');
});

test('a console error is caught', async ({ page }) => {
	const problems = watchPage(page);
	await page.goto('/');
	await page.evaluate(() => console.error('deliberate'));
	await expect.poll(() => problems).toContain('Console error: deliberate');
});

test('an error response is caught', async ({ page }) => {
	const problems = watchPage(page);
	await page.goto('/');
	// An address that's "not found" even signed out. A missing page would send a signed-out
	// browser to the sign-in page instead (story 1.2).
	await page.evaluate(() => fetch('/api/auth/no-such-address').catch(() => {}));
	await expect.poll(() => problems.some((p) => p.startsWith('HTTP 404:'))).toBe(true);
});

test('a failed request is caught', async ({ page }) => {
	const problems = watchPage(page);
	await page.goto('/');
	await page.route('**/deliberately-blocked', (route) => route.abort());
	await page.evaluate(() => fetch('/deliberately-blocked').catch(() => {}));
	await expect.poll(() => problems.some((p) => p.startsWith('Request failed:'))).toBe(true);
});

test('a request cancelled by navigating away is not a problem', async ({ page }) => {
	const problems = watchPage(page);
	// Waits until the app's code has loaded. Leaving while it's still loading makes WebKit report
	// "Importing a module script failed", a real error the check rightly catches.
	await page.goto('/', { waitUntil: 'networkidle' });
	// Holds the request open, so it's still in flight when the page navigates away.
	await page.route('**/slow-request', () => new Promise(() => {}));
	await Promise.all([
		page.waitForRequest('**/slow-request'),
		page.evaluate(() => void fetch('/slow-request').catch(() => {}))
	]);
	await page.goto('/?again');
	expect(problems).toEqual([]);
});

test('a request started as the page leaves, and cut off, is not a problem', async ({ page }) => {
	const problems = watchPage(page);
	await page.goto('/', { waitUntil: 'networkidle' });
	await page.route('**/late-request', () => new Promise(() => {}));
	// As a save can be, when a retry's wait ends while the page is reloading (story 2.8). WebKit
	// words that cancelled request as a refusal, "due to access control checks", and Playwright
	// reports it as a JavaScript error, though the page caught it.
	await page.evaluate(() =>
		document.addEventListener('visibilitychange', () => {
			sessionStorage.setItem('late-request', 'sent');
			void fetch('/late-request', { method: 'POST', body: 'x' }).catch(() => {});
		})
	);
	await page.reload();
	expect(await page.evaluate(() => sessionStorage.getItem('late-request'))).toBe('sent');
	// Nothing to wait for: WebKit reported it about 0.1 seconds after the reload began.
	await page.waitForTimeout(500);
	expect(problems).toEqual([]);
});

test('WebKit’s refusal of a request to another site is still caught', async ({
	page,
	browserName,
	baseURL
}) => {
	test.skip(browserName !== 'webkit', 'The wording is WebKit’s');
	const problems = watchPage(page);
	// A made-up site asks the app for a page. The app doesn't let other sites read its answers.
	await page.route('http://elsewhere.test/', (route) =>
		route.fulfill({ contentType: 'text/html', body: '<p>Elsewhere</p>' })
	);
	await page.goto('http://elsewhere.test/');
	await page.evaluate((app) => fetch(app).catch(() => {}), new URL('/signin', baseURL).href);
	await expect
		.poll(() => problems)
		.toContainEqual(
			expect.stringMatching(/^JavaScript error: .*\/signin due to access control checks\.$/)
		);
});

test('an accessibility violation is caught', async ({ page }) => {
	await page.goto('/');
	await page.evaluate(() => {
		const img = document.createElement('img');
		img.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
		// Outside the app's root element: if the page is still hydrating, Svelte removes elements
		// it didn't render inside its root, which made this test pass or fail by timing.
		document.body.append(img);
	});
	expect(await axeViolations(page)).toEqual([expect.stringMatching(/^image-alt /)]);
});

appTest.describe('a problem the test expects', () => {
	appTest.use({ expectedProblems: [/^HTTP 404: .*\/api\/auth\/expected-missing$/] });

	appTest('does not fail the test', async ({ page }) => {
		await page.goto('/');
		const status = await page.evaluate(() =>
			fetch('/api/auth/expected-missing').then((r) => r.status)
		);
		expect(status).toBe(404);
	});
});
