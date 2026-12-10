// A stand-in for Google's two sign-in steps, so tests run Cold Open's real sign-in code end to end
// without a real Google account (story 1.2):
//
// 1. Google's sign-in page, in the browser: `fakeGoogleRedirect` sends the writer straight back to
//    Cold Open with a code, as Google would once they'd picked an account.
// 2. Google's token exchange, on the server: `fakeTokenResponse` answers it, after checking the
//    code is the one issued and that the server proved it started this sign-in (PKCE).
//
// The code carries the account the test chose, so nothing has to be shared between the two steps.
import { createHash } from 'node:crypto';

/** A Google account as a test describes it. */
export interface FakeAccount {
	email: string;
	/** Google's account id. Made from the email unless given, for an account whose email changes. */
	id?: string;
	name?: string;
	/** Whether Google has verified the account owns the email. Usually true. */
	emailVerified?: boolean;
}

export const GOOGLE_AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';

const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');

interface Code {
	account: FakeAccount;
	challenge: string;
	redirectUri: string;
}

/**
 * Where Google would send the browser back to, for a sign-in page address Cold Open sent it to.
 * Throws if that address is missing what a real sign-in needs.
 */
export function fakeGoogleRedirect(authorizeUrl: string, account: FakeAccount): string {
	const url = new URL(authorizeUrl);
	const get = (name: string) => {
		const value = url.searchParams.get(name);
		if (!value) throw new Error(`The Google sign-in address has no ${name}.`);
		return value;
	};
	if (get('code_challenge_method') !== 'S256') throw new Error('PKCE must use S256.');
	if (get('response_type') !== 'code') throw new Error('Must ask for a code.');
	get('client_id');
	const code: Code = {
		account,
		challenge: get('code_challenge'),
		redirectUri: get('redirect_uri')
	};
	const back = new URL(code.redirectUri);
	back.searchParams.set('code', base64url(JSON.stringify(code)));
	back.searchParams.set('state', get('state'));
	return back.toString();
}

/** An ID token in Google's format. Unsigned: Cold Open takes it straight from the token exchange. */
function idToken(account: FakeAccount, clientId: string): string {
	const now = Math.floor(Date.now() / 1000);
	const claims = {
		iss: 'https://accounts.google.com',
		aud: clientId,
		// Google's account id, which doesn't change if the email does. Made from the email unless given.
		sub: account.id ?? createHash('sha256').update(account.email).digest('hex').slice(0, 21),
		email: account.email,
		email_verified: account.emailVerified ?? true,
		name: account.name ?? account.email.split('@')[0],
		iat: now,
		exp: now + 3600
	};
	return `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(JSON.stringify(claims))}.fake`;
}

/** Google's answer to a token exchange request: the tokens, or a 400 if the request is wrong. */
export function fakeTokenResponse(body: URLSearchParams): Response {
	const refuse = (why: string) =>
		Response.json({ error: 'invalid_grant', error_description: why }, { status: 400 });
	let code: Code;
	try {
		code = JSON.parse(Buffer.from(body.get('code') ?? '', 'base64url').toString());
	} catch {
		return refuse('Unknown code.');
	}
	const verifier = body.get('code_verifier') ?? '';
	if (createHash('sha256').update(verifier).digest('base64url') !== code.challenge)
		return refuse('The code verifier does not match the challenge.');
	if (body.get('redirect_uri') !== code.redirectUri) return refuse('Different redirect_uri.');
	if (body.get('grant_type') !== 'authorization_code') return refuse('Wrong grant type.');
	const clientId = body.get('client_id');
	if (!clientId || !body.get('client_secret')) return refuse('No client credentials.');
	return Response.json({
		access_token: 'fake-access-token',
		id_token: idToken(code.account, clientId),
		token_type: 'Bearer',
		expires_in: 3600,
		scope:
			'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile'
	});
}

/** A `fetch` that answers Google's token exchange with the fake, and passes everything else on. */
export function withFakeGoogle(realFetch: typeof fetch): typeof fetch {
	return async (input, init) => {
		const request = new Request(input, init);
		if (request.method === 'POST' && request.url === GOOGLE_TOKEN)
			return fakeTokenResponse(new URLSearchParams(await request.text()));
		// The same request, since making it may have used up the body `input` came with.
		return realFetch(request);
	};
}
