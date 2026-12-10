// Which pages need a signed-in writer, and where sign-in sends them afterwards (story 1.2).
// Pure functions, used by src/hooks.server.ts and the sign-in page.

/** The sign-in page. */
export const SIGN_IN_PATH = '/sign-in';

/** The address the "Sign out" button posts to. */
export const SIGN_OUT_PATH = '/sign-out';

/** Where a writer goes after signing in when there's nowhere better: the project list. */
export const HOME_PATH = '/';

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
	// form post, so coming back to it would be an error page.
	if (url.pathname === SIGN_IN_PATH || url.pathname === SIGN_OUT_PATH) return HOME_PATH;
	return `${url.pathname}${url.search}${url.hash}`;
}

/** The sign-in page's address, remembering the page to come back to. */
export function signInUrl(returnTo: string): string {
	const path = returnPath(returnTo);
	return path === HOME_PATH ? SIGN_IN_PATH : `${SIGN_IN_PATH}?returnTo=${encodeURIComponent(path)}`;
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
