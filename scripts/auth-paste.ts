// Sets up sign-in locally (story 1.2), saving each setting from the clipboard into .env without it
// ever being shown. Copy one of these, then run `npm run auth:paste`:
//
//   - the Client ID from Google Cloud (ends in .apps.googleusercontent.com)
//   - the Client secret from Google Cloud (starts with GOCSPX-)
//   - the emails allowed to sign in, separated by commas
//
// Every run also makes sure .env has a session secret (made here, at random) and the local address,
// http://localhost:5173. Nothing it prints includes a secret, and it clears the clipboard after
// reading the Client secret.
//
//   npm run auth:paste -- --new-secret
//
// puts a new random session secret on the clipboard instead, to paste into Vercel's settings
// (each environment gets its own). Nothing is saved or printed.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { hasEnvValue, recogniseSignInPaste, setEnvValues } from '#lib/server/env-file.ts';
import { clearClipboard, readClipboard, writeClipboard } from './clipboard.ts';

const ENV_FILE = '.env';
const LOCAL_URL = 'http://localhost:5173';

/** A new session secret: 32 random bytes, 43 characters. */
const newSecret = () => randomBytes(32).toString('base64url');

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

if (process.argv.includes('--new-secret')) {
	writeClipboard(newSecret());
	console.log(
		'A new session secret is on the clipboard. Paste it into Vercel as BETTER_AUTH_SECRET, then copy something else over it.'
	);
	process.exit(0);
}

let pasted: string;
try {
	pasted = readClipboard();
} catch {
	fail("Couldn't read the clipboard on this computer.");
}
const setting = recogniseSignInPaste(pasted);
if (!setting) {
	fail(
		"The clipboard doesn't hold a sign-in setting. Copy the Client ID or Client secret from Google Cloud, or the allowed emails separated by commas, then run this again. Nothing was saved."
	);
}
// One read, with a missing file treated as empty, so nothing can change between a check and the read.
let before = '';
try {
	before = readFileSync(ENV_FILE, 'utf8');
} catch (error) {
	if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
const values: Record<string, string> = { [setting.name]: setting.value };
const added: string[] = [];
if (!hasEnvValue(before, 'BETTER_AUTH_SECRET')) {
	values.BETTER_AUTH_SECRET = newSecret();
	added.push('a new random BETTER_AUTH_SECRET');
}
if (!hasEnvValue(before, 'BETTER_AUTH_URL')) {
	values.BETTER_AUTH_URL = LOCAL_URL;
	added.push(`BETTER_AUTH_URL=${LOCAL_URL}`);
}
// A new .env is readable only by its owner (on macOS and Linux; Windows ignores the mode).
writeFileSync(ENV_FILE, setEnvValues(before, values), { mode: 0o600 });
// Only once it's saved: if saving failed, the secret is still on the clipboard to try again.
if (setting.name === 'GOOGLE_CLIENT_SECRET') {
	try {
		clearClipboard();
	} catch {
		console.warn('Couldn’t clear the clipboard. Copy something else over it.');
	}
}

const saved =
	setting.name === 'ALLOWED_EMAILS'
		? `ALLOWED_EMAILS (${setting.count} ${setting.count === 1 ? 'email' : 'emails'})`
		: setting.name;
console.log(`Saved to .env: ${[saved, ...added].join(', ')}.`);
if (setting.name === 'GOOGLE_CLIENT_SECRET') console.log('The clipboard was cleared.');
const missing = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'ALLOWED_EMAILS'].filter(
	(name) => name !== setting.name && !hasEnvValue(before, name)
);
if (missing.length > 0) console.log(`Still to paste: ${missing.join(', ')}.`);
else console.log('Sign-in is set up. Restart `npm run dev` to use it.');
