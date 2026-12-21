// Signing in through the fake Google in browser tests (fake-google.ts). When the app sends the
// browser to Google's sign-in page, it goes straight back instead, as if the writer had picked
// `account` there. The real Google is never reached.
import type { APIRequestContext, APIResponse, Page } from '@playwright/test';
import { fakeGoogleRedirect, GOOGLE_AUTHORIZE, type FakeAccount } from './fake-google.ts';
import { E2E_SETTINGS } from './settings.ts';

/** The sign-in form's post, whose answer sends the browser to Google. */
const isSignInPost = (url: URL) => url.pathname === '/sign-in';

/**
 * Answers Google's sign-in page as `account`, for every sign-in on this page from now on.
 *
 * Playwright can't intercept the browser's trip to Google itself: it only sees the first request
 * of a redirect, here the form post. So this lets the post through to the app, keeps the cookies
 * the app's answer sets, and sends the browser on to where Google would send the writer back to.
 * That's a tiny page that moves on at once, not a redirect, because WebKit can't be given one.
 */
export async function pickGoogleAccount(page: Page, account: FakeAccount): Promise<void> {
	await page.unroute(isSignInPost);
	await page.route(isSignInPost, async (route) => {
		if (route.request().method() !== 'POST') return route.continue();
		const response = await route.fetch({ maxRedirects: 0 });
		const location = response.headers().location ?? '';
		if (!location.startsWith(`${GOOGLE_AUTHORIZE}?`)) return route.fulfill({ response });
		const back = fakeGoogleRedirect(location, account).replaceAll('&', '&amp;');
		await route.fulfill({
			status: 200,
			headers: {
				'content-type': 'text/html; charset=utf-8',
				'set-cookie': response.headers()['set-cookie'] ?? ''
			},
			body: `<!doctype html><html lang="en"><title>Google</title><meta http-equiv="refresh" content="0; url=${back}">`
		});
	});
}

/** Opens `path`, signs in from the sign-in page it sends a signed-out browser to, and waits. */
export async function signIn(page: Page, account: FakeAccount, path = '/'): Promise<void> {
	await pickGoogleAccount(page, account);
	await page.goto(path);
	// Tapped while the sign-in page was still loading its scripts, leaving it made WebKit report
	// "Importing a module script failed" (CI, iPhone, PR #63). Let it finish loading first.
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'Sign in with Google' }).click();
	await page.waitForURL((url) => url.pathname !== '/sign-in' && !url.pathname.startsWith('/api/'));
}

/**
 * Signs in without a browser, through the same sign-in page and fake Google, and returns the
 * app's answer when Google sends the writer back: a redirect onwards, with the session cookie.
 */
export async function signInWithoutBrowser(
	request: APIRequestContext,
	account: FakeAccount
): Promise<APIResponse> {
	const started = await request.post('/sign-in', {
		form: {},
		// What a browser posting the form sends: SvelteKit refuses form posts from other sites, and
		// answers with a redirect only when asked for a page.
		headers: { origin: E2E_SETTINGS.BETTER_AUTH_URL, accept: 'text/html' },
		maxRedirects: 0
	});
	const google = started.headers().location ?? '';
	if (!google.startsWith(`${GOOGLE_AUTHORIZE}?`))
		throw new Error(`Sign-in didn't send the browser to Google: ${started.status()} ${google}`);
	return request.get(fakeGoogleRedirect(google, account), { maxRedirects: 0 });
}
