// Which pages need a signed-in writer, and where sign-in sends them afterwards (story 1.2).
// Pure functions, used by src/hooks.server.ts and the sign-in page.

/** The sign-in page. */
export const SIGN_IN_PATH = '/sign-in';

/** The address the "Sign out" button posts to. */
export const SIGN_OUT_PATH = '/sign-out';

/** Where a writer goes after signing in when there's nowhere better: the project list. */
export const HOME_PATH = '/';

/** The welcome screen, where a writer chooses a look the first time they sign in (story 1.3). */
export const WELCOME_PATH = '/welcome';

/**
 * Pages open to anyone. Every other page needs a signed-in writer, so a new page is private unless
 * it's added here. The mockups and the typing benchmark hold only sample text and exist only in
 * the sandbox (they answer "not found" on the live site).
 */
const PUBLIC_PATHS = [SIGN_IN_PATH, '/api/auth', '/mockups', '/bench'];

export function isPublicPath(pathname: string): boolean {
	return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/**
 * Addresses for the app's own code rather than for pages, such as saving a script (story 2.6).
 * Signed out, they answer 401 rather than sending the browser to the sign-in page, so the code that
 * called them can tell.
 */
export function isApiPath(pathname: string): boolean {
	return pathname.startsWith('/api/');
}

/**
 * A page address that's safe to send a writer to after signing in: a path on this site, never
 * another site. Anything else gives the project list, so a crafted sign-in link can't send someone
 * to a look-alike site (an open redirect).
 */
export function returnPath(value: string | null | undefined): string {
	// A path starts with one slash. `//host` and `/\host` would be read as another site.
	if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\'))
		return HOME_PATH;
	const url = new URL(value, 'https://cold-open.invalid');
	// Checked again once tidied up: `/.//host` and `/a/..//host` become `//host`.
	if (url.pathname.startsWith('//')) return HOME_PATH;
	// Coming back to the sign-in page itself would look like sign-in failed. Sign-out only takes a
	// form post, so coming back to it would be an error page. The welcome screen, once done, sends
	// the writer on to here, so coming back to it would go round in a circle.
	if ([SIGN_IN_PATH, SIGN_OUT_PATH, WELCOME_PATH].includes(url.pathname)) return HOME_PATH;
	return `${url.pathname}${url.search}${url.hash}`;
}

/** A page's address, remembering the page to go on to afterwards. */
function withReturnTo(page: string, returnTo: string): string {
	const path = returnPath(returnTo);
	return path === HOME_PATH ? page : `${page}?returnTo=${encodeURIComponent(path)}`;
}

/** The sign-in page's address, remembering the page to come back to. */
export const signInUrl = (returnTo: string) => withReturnTo(SIGN_IN_PATH, returnTo);

/** The welcome screen's address, remembering the page the writer was going to. */
export const welcomeUrl = (returnTo: string) => withReturnTo(WELCOME_PATH, returnTo);

/**
 * Whether a signed-in writer opening a page sees the welcome screen first: only until they've
 * chosen a look (an account's look is empty until then), and only for a private page opened in
 * the browser. A form post, such as signing out, goes ahead.
 */
export function needsWelcome(look: string | null | undefined, method: string, pathname: string) {
	return look == null && method === 'GET' && pathname !== WELCOME_PATH && !isPublicPath(pathname);
}

/**
 * The only sign-in addresses a browser may reach: the one Google sends the writer back to. Better
 * Auth has about 30 more (passwords, email changes, deleting an account, and so on). Cold Open uses
 * none of them, or calls them from its own server code, so they all answer "not found".
 */
export function isOpenAuthPath(pathname: string): boolean {
	return pathname === '/api/auth/callback/google';
}

/** The error code a refused sign-in comes back with (see auth.ts). */
export const NOT_ALLOWED = 'not_allowed';

/** What the sign-in page says after a sign-in that didn't work, from the code it came back with. */
export function signInError(code: string | null | undefined): string | undefined {
	if (!code) return undefined;
	if (code === NOT_ALLOWED) return "This account doesn't have access.";
	if (code === 'access_denied') return 'Sign-in was cancelled.';
	return "Sign-in didn't work. Please try again.";
}
