// Runs once before the browser tests. First it applies the migrations to the tests' database,
// which is always a throwaway one (e2e/settings.ts). Then it signs each test account in for the
// first time, one after the other. Otherwise the first tests in five browsers would all create the same new account at
// the same moment, and all but one would be refused ("unable_to_create_user"). That race is real
// but harmless for a writer, who could only hit it on their very first sign-in and would simply
// try again. Signing in here uses the real sign-in, through the fake Google. Each then chooses
// Typewriter on the welcome screen (story 1.3), so the other tests start on the page they open.
import { expect, test } from '@playwright/test';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { signInWithoutBrowser } from './google.ts';
import {
	autosaver,
	BROWSERS,
	creator,
	E2E_SETTINGS,
	lister,
	PARTNER,
	remover,
	reviser,
	scriptwriter,
	WRITER
} from './settings.ts';

test('the test database has every migration', async () => {
	const sql = postgres(E2E_SETTINGS.DATABASE_URL, { max: 1, onnotice: () => {} });
	try {
		await migrate(drizzle(sql), { migrationsFolder: 'drizzle' });
	} finally {
		await sql.end();
	}
});

for (const account of [
	WRITER,
	PARTNER,
	...BROWSERS.map(lister),
	...BROWSERS.map(creator),
	...BROWSERS.map(reviser),
	...BROWSERS.map(remover),
	...BROWSERS.map(scriptwriter),
	...BROWSERS.map(autosaver)
]) {
	test(`${account.email} has signed in once`, async ({ playwright }) => {
		const request = await playwright.request.newContext({ baseURL: E2E_SETTINGS.BETTER_AUTH_URL });
		const finished = await signInWithoutBrowser(request, account);
		expect(finished.headers().location).toBe('/');
		const welcomed = await request.post('/welcome', {
			form: { look: 'typewriter', returnTo: '/' },
			headers: { origin: E2E_SETTINGS.BETTER_AUTH_URL, accept: 'text/html' },
			maxRedirects: 0
		});
		expect(welcomed.headers().location).toBe('/');
		await request.dispose();
	});
}
