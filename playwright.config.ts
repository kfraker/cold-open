import { defineConfig, devices } from '@playwright/test';
import { E2E_SERVER_SETTINGS, TEST_DATABASE_PORT } from './e2e/settings';

// Project names are the browser names used in e2e/flows.json. Keep the two in step.
export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.ts',
	forbidOnly: !!process.env.CI,
	// No retries: a test that only passes on a second try is a bug to find, not to hide.
	retries: 0,
	reporter: [
		[process.env.CI ? 'github' : 'list'],
		['html', { open: 'never' }],
		['./e2e/flow-reporter.ts']
	],
	projects: [
		// Signs the test accounts in once, before the browsers start (accounts.setup.ts).
		{ name: 'accounts', testMatch: 'accounts.setup.ts' },
		...[
			{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
			{ name: 'firefox', use: { ...devices['Desktop Firefox'] } },
			{ name: 'webkit', use: { ...devices['Desktop Safari'] } },
			{ name: 'pixel-7', use: { ...devices['Pixel 7'] } },
			{ name: 'iphone-14', use: { ...devices['iPhone 14'] } }
		].map((project) => ({ ...project, dependencies: ['accounts'] }))
	],
	webServer: [
		// The tests' throwaway database. In CI a Postgres service is already listening on this port,
		// so this one isn't started; elsewhere it's a real Postgres from node_modules
		// (test-database.ts). It counts as started once its migrations are applied.
		{
			command: 'node e2e/test-database.ts',
			port: TEST_DATABASE_PORT,
			wait: { stdout: /Test database .* ready/ },
			stdout: 'pipe',
			reuseExistingServer: true
		},
		// 127.0.0.1, not localhost: the preview server listened only on IPv6 (::1), and Firefox
		// sometimes tried IPv4 first and was refused, which failed about 1 test in 30.
		{
			command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
			url: 'http://127.0.0.1:4173',
			// The tests run as the sandbox. These override any local .env, so browser tests never
			// reach a real database or a real Google account. A server that's already running isn't
			// reused, because it could have other settings: if port 4173 is taken, the run stops.
			reuseExistingServer: false,
			env: E2E_SERVER_SETTINGS
		}
	],
	use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure' }
});
