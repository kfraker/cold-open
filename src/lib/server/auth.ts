// Sign-in with Google, through Better Auth (story 1.2; decision log, 2026-12-08). This builds the
// configured Better Auth; src/hooks.server.ts gives it the settings and the database, and puts
// it on `event.locals.auth` for the pages.
//
// What's deliberate here, beyond Better Auth's defaults:
// - Only allow-listed Google accounts with a verified email get in, checked when an account would
//   be created and on every sign-in (and on every request, in hooks.server.ts).
// - Google's tokens are never stored. Cold Open only needs to know who someone is.
// - IP addresses aren't recorded, and telemetry is off.
// - Cookies are HttpOnly and SameSite=Lax everywhere, and Secure wherever the app is on https.
import { betterAuth, type BetterAuthOptions, type BetterAuthPlugin } from 'better-auth';
import { APP_NAME } from '../page-title.ts';
import { isAllowed } from './allow-list.ts';
import { NOT_ALLOWED, SIGN_IN_PATH } from './sign-in.ts';

export interface AuthConfig {
	/** Where Better Auth keeps users and sessions: the Drizzle adapter in the app. */
	database: BetterAuthOptions['database'];
	/** BETTER_AUTH_SECRET. */
	secret: string;
	/** BETTER_AUTH_URL: the app's own address. */
	baseURL: string;
	googleClientId: string;
	googleClientSecret: string;
	/** From ALLOWED_EMAILS, by parseAllowedEmails. */
	allowedEmails: Set<string>;
	/** In the app, the plugin that sets cookies through SvelteKit. */
	plugins?: BetterAuthPlugin[];
}

/** How long a session lasts without use. Using the app at least once a day extends it. */
export const SESSION_DAYS = 7;
const DAY = 60 * 60 * 24;

/** The Google token fields of an account, all blanked before it's saved. */
const NO_TOKENS = {
	accessToken: null,
	refreshToken: null,
	idToken: null,
	accessTokenExpiresAt: null,
	refreshTokenExpiresAt: null
};

export function createAuth(config: AuthConfig) {
	return betterAuth({
		appName: APP_NAME,
		baseURL: config.baseURL,
		secret: config.secret,
		database: config.database,
		telemetry: { enabled: false },
		socialProviders: {
			google: {
				clientId: config.googleClientId,
				clientSecret: config.googleClientSecret,
				// Always ask which Google account, so a writer signed in to several picks the right one.
				prompt: 'select_account',
				// The saved email follows Google's at every sign-in. The allow-list is checked against
				// Google's email at sign-in and against the saved one on every request, so if the two
				// differed (the writer changed their Google email), sign-in would let them in and the
				// next page would put them straight back out.
				overrideUserInfoOnSignIn: true
			}
		},
		user: {
			// The writer's look (story 1.3), on the user so every request has it with the session.
			// Saved only by the app's own server code (welcome and Settings), through updateUser:
			// Better Auth's own address for that answers "not found" (sign-in.ts).
			additionalFields: { look: { type: 'string', required: false } },
			// Runs before a new account is created and on every Google sign-in, with what Google
			// says now. A refusal sends the browser to the sign-in page with ?error=not_allowed.
			validateUserInfo: ({ user }) =>
				isAllowed(config.allowedEmails, user) ? undefined : { error: NOT_ALLOWED }
		},
		// A returning writer's account isn't updated, so the blank tokens stay blank.
		account: { updateAccountOnSignIn: false },
		databaseHooks: {
			account: { create: { before: async (account) => ({ data: { ...account, ...NO_TOKENS } }) } }
		},
		session: { expiresIn: SESSION_DAYS * DAY, updateAge: DAY },
		advanced: {
			ipAddress: { disableIpTracking: true },
			useSecureCookies: config.baseURL.startsWith('https://'),
			defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' }
		},
		// Any sign-in error lands back on the sign-in page, which explains it.
		onAPIError: { errorURL: `${config.baseURL}${SIGN_IN_PATH}` },
		plugins: config.plugins ?? []
	});
}

export type Auth = ReturnType<typeof createAuth>;
