// The whole Google sign-in, through Cold Open's Better Auth set-up, with Google faked
// (e2e/fake-google.ts) and an in-memory database. The browser tests prove the same flow in real
// browsers against Postgres.
import { memoryAdapter } from 'better-auth/adapters/memory';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeGoogleRedirect, withFakeGoogle, type FakeAccount } from '../../../e2e/fake-google.ts';
import { parseAllowedEmails } from './allow-list.ts';
import { createAuth, SESSION_DAYS } from './auth.ts';
import { NOT_ALLOWED } from './sign-in.ts';

const ALLOWED = 'writer@example.com, Partner@Example.com';

type Tables = Record<string, Record<string, unknown>[]>;

function setUp({
	baseURL = 'http://localhost:5173',
	allowed = ALLOWED,
	db = { user: [], session: [], account: [], verification: [] } as Tables
}: { baseURL?: string; allowed?: string; db?: Tables } = {}) {
	const auth = createAuth({
		database: memoryAdapter(db),
		secret: 'a-test-secret-that-is-at-least-32-characters',
		baseURL,
		googleClientId: 'test.apps.googleusercontent.com',
		googleClientSecret: 'test-client-secret',
		allowedEmails: parseAllowedEmails(allowed)
	});
	return { auth, db, baseURL };
}

/** The error a sign-in page address carries, if it's the sign-in page. */
function refusal(location: string): string | null {
	const url = new URL(location, 'http://localhost:5173');
	return url.pathname === '/sign-in' ? url.searchParams.get('error') : null;
}

/** The cookies a response sets, as one Cookie header, and each Set-Cookie line. */
function cookiesOf(response: Response) {
	const lines = response.headers.getSetCookie();
	return { header: lines.map((line) => line.split(';')[0]).join('; '), lines };
}

/** Signs in through the fake Google, and returns where the app sent the browser at the end. */
async function signIn({ auth, baseURL }: ReturnType<typeof setUp>, account: FakeAccount) {
	const started = await auth.api.signInSocial({
		body: { provider: 'google', callbackURL: '/projects', errorCallbackURL: '/sign-in' },
		asResponse: true
	});
	const { url } = (await started.json()) as { url: string };
	const callback = fakeGoogleRedirect(url, account);
	expect(callback.startsWith(`${baseURL}/api/auth/callback/google?`)).toBe(true);
	const finished = await auth.handler(
		new Request(callback, { headers: { cookie: cookiesOf(started).header } })
	);
	expect(finished.status).toBe(302);
	return { location: finished.headers.get('location')!, cookies: cookiesOf(finished) };
}

beforeEach(() => {
	vi.stubGlobal(
		'fetch',
		withFakeGoogle(() => Promise.reject(new Error('No network in tests')))
	);
});
afterEach(() => vi.unstubAllGlobals());

describe('signing in with Google', () => {
	it('lets an allowed account in, with a session cookie, and goes to the page asked for', async () => {
		const app = setUp();
		const { location, cookies } = await signIn(app, { email: 'writer@example.com' });
		expect(location).toBe('/projects');
		const session = await app.auth.api.getSession({
			headers: new Headers({ cookie: cookies.header })
		});
		expect(session?.user.email).toBe('writer@example.com');
	});

	it('matches the allow-list without regard to case', async () => {
		const app = setUp();
		const { location } = await signIn(app, { email: 'partner@example.COM' });
		expect(location).toBe('/projects');
	});

	it("refuses an account that isn't on the allow-list, and creates no account", async () => {
		const app = setUp();
		const { location, cookies } = await signIn(app, { email: 'stranger@example.com' });
		expect(refusal(location)).toBe(NOT_ALLOWED);
		expect(app.db.user).toEqual([]);
		expect(app.db.session).toEqual([]);
		expect(cookies.header).not.toMatch(/session_token=[^;]/);
	});

	it("refuses an allowed email that Google hasn't verified the account owns", async () => {
		const app = setUp();
		const { location } = await signIn(app, { email: 'writer@example.com', emailVerified: false });
		expect(refusal(location)).toBe(NOT_ALLOWED);
		expect(app.db.user).toEqual([]);
	});

	it('refuses everyone when the allow-list is empty', async () => {
		const app = setUp({ allowed: '' });
		const { location } = await signIn(app, { email: 'writer@example.com' });
		expect(refusal(location)).toBe(NOT_ALLOWED);
	});

	it('refuses a returning writer who has been taken off the allow-list', async () => {
		const app = setUp();
		await signIn(app, { email: 'writer@example.com' });
		const later = setUp({ db: app.db, allowed: 'partner@example.com' });
		const { location } = await signIn(later, { email: 'writer@example.com' });
		expect(refusal(location)).toBe(NOT_ALLOWED);
		expect(app.db.session).toHaveLength(1);
	});

	// Found in review: the allow-list was checked against Google's email at sign-in, but against
	// the email saved when the account was first made on every page after. A writer whose Google
	// email had changed was let in, then put straight back out, with no message.
	it('keeps the saved email in step with Google, so a changed email still gets in', async () => {
		const app = setUp({ allowed: 'old@example.com' });
		await signIn(app, { id: 'google-account-1', email: 'old@example.com' });
		const later = setUp({ db: app.db, allowed: 'new@example.com' });
		const { location, cookies } = await signIn(later, {
			id: 'google-account-1',
			email: 'new@example.com'
		});
		expect(location).toBe('/projects');
		expect(app.db.user).toHaveLength(1);
		const session = await later.auth.api.getSession({
			headers: new Headers({ cookie: cookies.header })
		});
		expect(session?.user.email).toBe('new@example.com');
	});

	it("keeps none of Google's tokens, and no IP address", async () => {
		const app = setUp();
		await signIn(app, { email: 'writer@example.com' });
		await signIn(app, { email: 'writer@example.com' });
		expect(app.db.account).toHaveLength(1);
		const [account] = app.db.account;
		expect(account).toMatchObject({
			providerId: 'google',
			accessToken: null,
			refreshToken: null,
			idToken: null,
			accessTokenExpiresAt: null,
			refreshTokenExpiresAt: null
		});
		// Better Auth writes a blank where the address would go.
		expect(app.db.session.map((s) => s.ipAddress || null)).toEqual([null, null]);
	});

	it('sends a failed sign-in back to the sign-in page', async () => {
		const app = setUp();
		const started = await app.auth.api.signInSocial({
			body: { provider: 'google', callbackURL: '/', errorCallbackURL: '/sign-in' },
			asResponse: true
		});
		const { url } = (await started.json()) as { url: string };
		// Google says the writer cancelled.
		const state = new URL(url).searchParams.get('state')!;
		const response = await app.auth.handler(
			new Request(`${app.baseURL}/api/auth/callback/google?error=access_denied&state=${state}`, {
				headers: { cookie: cookiesOf(started).header }
			})
		);
		expect(refusal(response.headers.get('location')!)).toBe('access_denied');
	});

	it('sends a sign-in it never started to the sign-in page', async () => {
		const app = setUp();
		const response = await app.auth.handler(
			new Request(`${app.baseURL}/api/auth/callback/google?code=x`)
		);
		expect(response.headers.get('location')).toBe(
			'http://localhost:5173/sign-in?error=state_not_found'
		);
	});
});

describe('the session cookie', () => {
	it('is HttpOnly, SameSite=Lax and lasts a week without use', async () => {
		const { cookies } = await signIn(setUp(), { email: 'writer@example.com' });
		const line = cookies.lines.find((l) => l.startsWith('better-auth.session_token='))!;
		expect(line).toMatch(/; HttpOnly/i);
		expect(line).toMatch(/; SameSite=Lax/i);
		expect(line).toContain(`Max-Age=${SESSION_DAYS * 24 * 60 * 60}`);
	});

	it('is also Secure on https', async () => {
		const { cookies } = await signIn(setUp({ baseURL: 'https://coldopen.example' }), {
			email: 'writer@example.com'
		});
		const line = cookies.lines.find((l) => l.startsWith('__Secure-better-auth.session_token='))!;
		expect(line).toMatch(/; Secure/i);
		expect(line).toMatch(/; HttpOnly/i);
		expect(line).toMatch(/; SameSite=Lax/i);
	});
});

// Found in review: the fake used up a request's body, then passed the original on.
describe('the fake Google', () => {
	it('passes other requests on with their body intact', async () => {
		const real = vi.fn(
			async (input: RequestInfo | URL) => new Response(await (input as Request).text())
		);
		const fakeFetch = withFakeGoogle(real as typeof fetch);
		const response = await fakeFetch(
			new Request('https://example.com/', { method: 'POST', body: 'hello' })
		);
		expect(await response.text()).toBe('hello');
	});
});

describe("the writer's look (story 1.3)", () => {
	it('starts empty, is saved to the account, and comes with the session on every device', async () => {
		const app = setUp();
		const first = await signIn(app, { email: 'writer@example.com' });
		const headers = new Headers({ cookie: first.cookies.header });
		// Postgres gives null; this in-memory database leaves the field out. The app treats both alike.
		expect((await app.auth.api.getSession({ headers }))?.user.look ?? null).toBeNull();
		await app.auth.api.updateUser({ headers, body: { look: 'studio' } });
		const other = await signIn(app, { email: 'writer@example.com' });
		const session = await app.auth.api.getSession({
			headers: new Headers({ cookie: other.cookies.header })
		});
		expect(session?.user.look).toBe('studio');
	});
});

describe('signing out', () => {
	it('ends the session on the server, so the old cookie no longer works', async () => {
		const app = setUp();
		const { cookies } = await signIn(app, { email: 'writer@example.com' });
		const headers = new Headers({ cookie: cookies.header });
		await app.auth.api.signOut({ headers });
		expect(app.db.session).toEqual([]);
		expect(await app.auth.api.getSession({ headers })).toBeNull();
	});
});
