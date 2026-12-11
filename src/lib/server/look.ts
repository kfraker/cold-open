// Saving a signed-in writer's look (story 1.3), from the welcome screen or the Settings menu.
import type { RequestEvent } from '@sveltejs/kit';
import { findLook } from '../design/looks.ts';
import { COOKIES, PREFERENCE_MAX_AGE } from '../preferences.ts';

type LookEvent = Pick<RequestEvent, 'locals' | 'request' | 'cookies' | 'url'>;

/**
 * Keeps a look in the device's look cookie, so the sign-in page has it after signing out. Read
 * and changed by the page's own script too (shell/preferences.svelte.ts), so not HttpOnly.
 */
export function keepLookOnDevice(event: Pick<RequestEvent, 'cookies' | 'url'>, look: string) {
	event.cookies.set(COOKIES.look, look, {
		path: '/',
		maxAge: PREFERENCE_MAX_AGE,
		sameSite: 'lax',
		httpOnly: false,
		secure: event.url.protocol === 'https:'
	});
}

/**
 * Saves a look to the signed-in writer's account, so it's the same on every device, and in the
 * device's look cookie, so the sign-in page keeps it after signing out. Saves nothing and returns
 * false for anything that isn't a look's id.
 */
export async function saveLook(event: LookEvent, look: unknown): Promise<boolean> {
	if (typeof look !== 'string' || !findLook(look)) return false;
	await event.locals.auth.api.updateUser({ headers: event.request.headers, body: { look } });
	keepLookOnDevice(event, look);
	return true;
}
