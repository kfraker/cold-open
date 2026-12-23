import { json, redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { sequence } from '@sveltejs/kit/hooks';
import { getRequestEvent } from '$app/server';
import {
	ALLOWED_EMAILS,
	APP_ENV,
	BETTER_AUTH_SECRET,
	BETTER_AUTH_URL,
	DATABASE_URL,
	GOOGLE_CLIENT_ID,
	GOOGLE_CLIENT_SECRET,
	VERCEL_ENV
} from '$app/env/private';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import {
	COOKIES,
	DEFAULT_HTML_TAG,
	htmlTag,
	knownLook,
	readPreferences
} from '#lib/preferences.ts';
import { isAllowed, parseAllowedEmails } from '#lib/server/allow-list.ts';
import { createAuth, type Auth } from '#lib/server/auth.ts';
import { keepLookOnDevice } from '#lib/server/look.ts';
import { projectsFor, type Database } from '#lib/server/projects.ts';
import * as schema from '#lib/server/db/schema.ts';
import { assertSettings, driverUrl } from '#lib/server/settings.ts';
import {
	isApiPath,
	isOpenAuthPath,
	isPublicPath,
	needsWelcome,
	returnPath,
	SIGN_IN_PATH,
	signInUrl,
	welcomeUrl
} from '#lib/server/sign-in.ts';

// Each setting was already checked on its own (src/env.ts). This checks they agree: a sandbox
// app must use the sandbox database, and a Vercel preview must be a sandbox. If not, the app
// doesn't start, so it can never fall back to the wrong database. Then sign-in is set up.
export const init: ServerInit = () => {
	assertSettings({
		appEnv: APP_ENV,
		databaseUrl: DATABASE_URL,
		vercelEnv: VERCEL_ENV,
		baseUrl: BETTER_AUTH_URL
	});
	allowedEmails = parseAllowedEmails(ALLOWED_EMAILS);
	// Pooled, so `prepare: false`: Neon's pooler doesn't keep sessions. postgres.js connects on the
	// first query, so pages that don't need the database never open a connection.
	db = drizzle(postgres(driverUrl(DATABASE_URL), { prepare: false }), { schema });
	auth = createAuth({
		database: drizzleAdapter(db, { provider: 'pg', schema, usePlural: true }),
		secret: BETTER_AUTH_SECRET,
		baseURL: BETTER_AUTH_URL,
		googleClientId: GOOGLE_CLIENT_ID,
		googleClientSecret: GOOGLE_CLIENT_SECRET,
		allowedEmails,
		// Lets the sign-in and sign-out pages' server code set cookies through SvelteKit.
		plugins: [sveltekitCookies(getRequestEvent)]
	});
};

// Set up once the settings are checked, before the first request.
let allowedEmails: Set<string>;
let auth: Auth;
let db: Database;

// Story 1.2: every page needs a signed-in writer, except the few in sign-in.ts. Signed out, a
// private page sends the browser to the sign-in page, which brings it back afterwards.
const signIn: Handle = async ({ event, resolve }) => {
	event.locals.auth = auth;
	const { pathname } = event.url;
	if (pathname.startsWith('/api/auth/')) {
		// A plain answer: these are addresses for programs, not pages.
		if (!isOpenAuthPath(pathname)) return new Response('Not found', { status: 404 });
		return auth.handler(event.request);
	}
	// Sign-in only works on the app's own address, where Google sends the writer back to: the
	// cookie that matches Google's answer is set on whichever address the sign-in started from. So
	// the sign-in page moves there from any other address for the same app, such as 127.0.0.1
	// instead of localhost, or a Vercel deployment's own address.
	if (pathname === SIGN_IN_PATH && event.url.origin !== BETTER_AUTH_URL) {
		redirect(303, `${BETTER_AUTH_URL}${pathname}${event.url.search}`, {
			external: [BETTER_AUTH_URL]
		});
	}

	// Better Auth only looks the session up when there's a session cookie.
	let session = await auth.api.getSession({ headers: event.request.headers });
	if (session && !isAllowed(allowedEmails, session.user)) {
		// Taken off the allow-list since signing in: the session ends here, at their next click. If
		// ending it fails (another tab may have just ended it), access still ends.
		await auth.api
			.revokeSession({ headers: event.request.headers, body: { token: session.session.token } })
			.catch(() => {});
		session = null;
	}
	event.locals.user = session?.user ?? null;
	// Story 1.4: the only way pages reach projects, as this writer.
	event.locals.projects = session ? projectsFor(db, session.user, allowedEmails) : null;

	if (!session && !isPublicPath(pathname)) {
		if (isApiPath(pathname)) return json({ message: 'Signed out' }, { status: 401 });
		redirect(303, signInUrl(pathname + event.url.search));
	}
	// Already signed in (perhaps in another tab): straight on to the page sign-in would go to.
	if (session && pathname === SIGN_IN_PATH)
		redirect(303, returnPath(event.url.searchParams.get('returnTo')));
	// Story 1.3: until a writer has chosen a look, the welcome screen comes first, then the page.
	if (session && needsWelcome(session.user.look, event.request.method, pathname))
		redirect(303, welcomeUrl(pathname + event.url.search));
	return resolve(event);
};

// The writer's look and theme go on <html> before the page is sent, so the first paint is already
// in their colours (story 1.1). Signed in, the look is the account's, the same on every device
// (story 1.3); the theme stays the device's.
const preferences: Handle = ({ event, resolve }) => {
	const preferences = readPreferences((name) => event.cookies.get(name));
	const user = event.locals.user;
	if (user) {
		preferences.look = knownLook(user.look);
		// Found in review (PR #45): a device where the look wasn't chosen kept an older one for the
		// sign-in page. Once chosen, the account's look is kept on each device it's used on.
		if (user.look != null && event.cookies.get(COOKIES.look) !== preferences.look)
			keepLookOnDevice(event, preferences.look);
	}
	event.locals.preferences = preferences;
	const tag = htmlTag(preferences);
	return resolve(event, {
		transformPageChunk: ({ html }) => html.replace(DEFAULT_HTML_TAG, tag)
	});
};

export const handle = sequence(signIn, preferences);
