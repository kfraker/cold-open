// The sign-in settings (story 1.2), and the checks src/env.ts runs on each when the app starts.
// See docs/services.md for where each one is set. No message here ever repeats a value, because
// two of them are secrets.
//
// - BETTER_AUTH_SECRET: signs the session cookie. A secret, different in every environment.
// - BETTER_AUTH_URL: the app's own address, which Google sends the writer back to.
// - GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET: the Google sign-in client. The secret is a secret.
// - ALLOWED_EMAILS: who may sign in (allow-list.ts). Missing or empty lets no one in.

const PASTE = 'Run `npm run auth:paste` to set it locally.';

/** The shortest secret accepted: 32 characters, as Better Auth recommends. */
export const MIN_SECRET_LENGTH = 32;

export function parseAuthSecret(value: string | undefined): string {
	if (!value) throw new Error(`Missing. ${PASTE}`);
	if (value.length < MIN_SECRET_LENGTH)
		throw new Error(`Too short: it must be at least ${MIN_SECRET_LENGTH} characters.`);
	return value;
}

/** Addresses allowed to use plain http: this computer only. Everywhere else needs https. */
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

/** The app's address: just a scheme, host and optional port, like https://coldopen.kfraker.dev. */
export function parseBaseUrl(value: string | undefined): string {
	if (!value) throw new Error(`Missing. ${PASTE}`);
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		throw new Error(`Isn't an address: "${value}".`);
	}
	if (url.origin !== value)
		throw new Error(`Must be just the address, like https://example.com, not "${value}".`);
	if (url.protocol !== 'https:' && !LOCAL_HOSTS.includes(url.hostname))
		throw new Error(
			`Must start with https:// (http:// is only for this computer), not "${value}".`
		);
	return value;
}

export function parseGoogleClientId(value: string | undefined): string {
	if (!value) throw new Error(`Missing. ${PASTE}`);
	if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(value))
		throw new Error(
			"Isn't a Google client ID: they end in .apps.googleusercontent.com. Copy the Client ID from Google Cloud."
		);
	return value;
}

export function parseGoogleClientSecret(value: string | undefined): string {
	if (!value) throw new Error(`Missing. ${PASTE}`);
	if (/\s/.test(value)) throw new Error('Contains a space or line break. Copy it again.');
	return value;
}
