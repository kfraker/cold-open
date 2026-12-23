// The settings the browser tests run the app with: the sandbox, on a local database that has no
// real data, signing in through the fake Google (fake-google.ts). Shared by playwright.config.ts
// and the startup tests. None of these values is a real secret or a real account.

/**
 * Where the tests' throwaway database listens (test-database.ts, or CI's Postgres). Not Postgres's
 * usual 5432, so the tests never use some other Postgres that happens to be running.
 */
export const TEST_DATABASE_PORT = 54329;

/** The accounts the tests sign in with. */
export const WRITER = { email: 'writer@example.com', name: 'Test Writer' };
export const PARTNER = { email: 'partner@example.com', name: 'Test Partner' };
export const STRANGER = { email: 'stranger@example.com', name: 'Not Allowed' };

/** The browsers the tests run in (playwright.config.ts and flows.json). */
export const BROWSERS = ['chromium', 'firefox', 'webkit', 'pixel-7', 'iphone-14'];

/**
 * A writer signing in for the first time (story 1.3), one per browser, so the browsers' tests
 * never share one. Each test that uses it deletes the account first.
 */
export const newcomer = (browser: string) => ({
	email: `newcomer-${browser}@example.com`,
	name: 'New Writer'
});

/**
 * A writer with projects of their own (story 1.5), one per browser, so one browser's projects never
 * show up in another's list. Signed in once by accounts.setup.ts.
 */
export const lister = (browser: string) => ({
	email: `projects-${browser}@example.com`,
	name: 'Project Writer'
});

/**
 * A writer who creates projects (story 1.6), one per browser, kept apart from `lister` so the
 * project list's tests and these never see each other's projects. Signed in once by
 * accounts.setup.ts.
 */
export const creator = (browser: string) => ({
	email: `create-${browser}@example.com`,
	name: 'Project Creator'
});

/**
 * A writer who renames and duplicates projects (story 1.7), one per browser, kept apart from the
 * others so their projects never mix. Signed in once by accounts.setup.ts.
 */
export const reviser = (browser: string) => ({
	email: `revise-${browser}@example.com`,
	name: 'Project Reviser'
});

/**
 * A writer who deletes and restores projects (story 1.8), one per browser, kept apart from the
 * others so their projects never mix. Signed in once by accounts.setup.ts.
 */
export const remover = (browser: string) => ({
	email: `remove-${browser}@example.com`,
	name: 'Project Remover'
});

/**
 * A writer who writes in the editor (story 2.2), one per browser, kept apart from the others so
 * their projects never mix. Signed in once by accounts.setup.ts.
 */
export const scriptwriter = (browser: string) => ({
	email: `write-${browser}@example.com`,
	name: 'Script Writer'
});

/**
 * A writer whose script is saved as they write (story 2.6), one per browser, kept apart from the
 * others so their projects never mix. Signed in once by accounts.setup.ts.
 */
export const autosaver = (browser: string) => ({
	email: `autosave-${browser}@example.com`,
	name: 'Saving Writer'
});

export const E2E_SETTINGS = {
	APP_ENV: 'sandbox',
	DATABASE_URL: `postgres://ci@127.0.0.1:${TEST_DATABASE_PORT}/cold_open_sandbox`,
	BETTER_AUTH_SECRET: 'browser-tests-only-not-a-real-secret-0123456789',
	BETTER_AUTH_URL: 'http://127.0.0.1:4173',
	GOOGLE_CLIENT_ID: 'browser-tests.apps.googleusercontent.com',
	GOOGLE_CLIENT_SECRET: 'browser-tests-not-a-real-secret',
	ALLOWED_EMAILS: [
		WRITER,
		PARTNER,
		...BROWSERS.map(newcomer),
		...BROWSERS.map(lister),
		...BROWSERS.map(creator),
		...BROWSERS.map(reviser),
		...BROWSERS.map(remover),
		...BROWSERS.map(scriptwriter),
		...BROWSERS.map(autosaver)
	]
		.map((a) => a.email)
		.join(', ')
};

/**
 * The app server's settings in the browser tests: the above, plus the fake Google loaded into the
 * server (fake-google-server.ts). The fake refuses to load anywhere but the sandbox.
 */
export const E2E_SERVER_SETTINGS = {
	...E2E_SETTINGS,
	NODE_OPTIONS: '--import ./e2e/fake-google-server.ts'
};
