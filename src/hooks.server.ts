import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { APP_ENV, DATABASE_URL, VERCEL_ENV } from '$app/env/private';
import { DEFAULT_HTML_TAG, htmlTag, readPreferences } from '#lib/preferences.ts';
import { assertSettings } from '#lib/server/settings.ts';

// Each setting was already checked on its own (src/env.ts). This checks they agree: a sandbox
// app must use the sandbox database, and a Vercel preview must be a sandbox. If not, the app
// doesn't start, so it can never fall back to the wrong database.
export const init: ServerInit = () => {
	assertSettings({ appEnv: APP_ENV, databaseUrl: DATABASE_URL, vercelEnv: VERCEL_ENV });
};

// The writer's look and theme go on <html> before the page is sent, so the first paint is already
// in their colours (story 1.1).
export const handle: Handle = ({ event, resolve }) => {
	const preferences = readPreferences((name) => event.cookies.get(name));
	event.locals.preferences = preferences;
	const tag = htmlTag(preferences);
	return resolve(event, {
		transformPageChunk: ({ html }) => html.replace(DEFAULT_HTML_TAG, tag)
	});
};
