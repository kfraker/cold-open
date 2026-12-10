// The app's settings. SvelteKit checks each one when the app starts, and stops it with a clear
// message if one is missing or wrong. The checks themselves are in src/lib/server/settings.ts;
// src/hooks.server.ts then checks that the settings agree with each other.
import { defineEnvVars } from '@sveltejs/kit/env';
import {
	parseAuthSecret,
	parseBaseUrl,
	parseGoogleClientId,
	parseGoogleClientSecret
} from '#lib/server/auth-settings.ts';
import { parseAppEnv, parseDatabaseUrl } from '#lib/server/settings.ts';

export const variables = defineEnvVars({
	APP_ENV: {
		description: 'sandbox (local, the dev preview and CI) or production (the live site).',
		schema: parseAppEnv
	},
	DATABASE_URL: {
		description:
			'Postgres connection string. A secret: never print it. Locally, set it with `npm run db:paste-url`.',
		schema: (value) => {
			parseDatabaseUrl(value);
			return value as string;
		}
	},
	BETTER_AUTH_SECRET: {
		description:
			'Signs the session cookie: at least 32 random characters, different in every environment. A secret: never print it.',
		schema: parseAuthSecret
	},
	BETTER_AUTH_URL: {
		description:
			"The app's own address, like https://coldopen.kfraker.dev. Google sends writers back here.",
		schema: parseBaseUrl
	},
	GOOGLE_CLIENT_ID: {
		description: 'The Google sign-in client ID, from Google Cloud.',
		schema: parseGoogleClientId
	},
	GOOGLE_CLIENT_SECRET: {
		description: 'The Google sign-in client secret, from Google Cloud. A secret: never print it.',
		schema: parseGoogleClientSecret
	},
	ALLOWED_EMAILS: {
		description:
			'Who may sign in: emails separated by commas. Missing or empty lets no one in. Never in Git.',
		schema: (value) => value ?? ''
	},
	VERCEL_ENV: {
		description: 'Set by Vercel: production, preview or development. Unset elsewhere.',
		schema: (value) => value
	}
});
