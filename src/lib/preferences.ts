import { DEFAULT_LOOK, findLook } from './design/looks.ts';

// What a writer has chosen on this device: their look, their theme, and whether each side panel is
// open. Kept in cookies rather than local storage, so the server can draw the first paint in the
// right look and theme with the panels as they were left (story 1.1). Once a writer is signed in,
// their look comes from their account instead, so it's the same on every device (story 1.3); the
// cookie still keeps it on the device for the sign-in page.

export type ThemeChoice = 'system' | 'light' | 'dark';
export type PanelState = 'open' | 'closed';

export interface Preferences {
	/** A look's id from looks.ts. */
	look: string;
	/** `system` follows the device's light or dark setting. */
	theme: ThemeChoice;
	navigator: PanelState;
	details: PanelState;
}

/** The cookie that holds each preference. */
export const COOKIES: Record<keyof Preferences, string> = {
	look: 'look',
	theme: 'theme',
	navigator: 'panel-navigator',
	details: 'panel-details'
};

/** A year: a choice should outlast any break from writing. */
export const PREFERENCE_MAX_AGE = 60 * 60 * 24 * 365;

/** Where the Settings menu saves a signed-in writer's look to their account (story 1.3). */
export const LOOK_PATH = '/settings/look';

/** A saved look's id if it's still one of the looks, otherwise the default, Typewriter. */
export function knownLook(saved: string | null | undefined): string {
	return saved && findLook(saved) ? saved : DEFAULT_LOOK;
}

/** The preferences in a set of cookies. Anything missing or unrecognised gets the default. */
export function readPreferences(cookie: (name: string) => string | undefined): Preferences {
	const look = cookie(COOKIES.look);
	const theme = cookie(COOKIES.theme);
	const panel = (name: string): PanelState => (cookie(name) === 'closed' ? 'closed' : 'open');
	return {
		look: knownLook(look),
		theme: theme === 'light' || theme === 'dark' ? theme : 'system',
		navigator: panel(COOKIES.navigator),
		details: panel(COOKIES.details)
	};
}

/** The `<html>` start tag that app.html begins with: the default look, following the device. */
export const DEFAULT_HTML_TAG = `<html lang="en" data-look="${DEFAULT_LOOK}">`;

/** The `<html>` start tag for a writer's look and theme. */
export function htmlTag({ look, theme }: Pick<Preferences, 'look' | 'theme'>): string {
	return `<html lang="en" data-look="${look}"${theme === 'system' ? '' : ` data-theme="${theme}"`}>`;
}

/** A `document.cookie` assignment that keeps one preference for a year. */
export function preferenceCookie<K extends keyof Preferences>(
	key: K,
	value: Preferences[K],
	secure: boolean
): string {
	return `${COOKIES[key]}=${value}; Path=/; Max-Age=${PREFERENCE_MAX_AGE}; SameSite=Lax${secure ? '; Secure' : ''}`;
}
