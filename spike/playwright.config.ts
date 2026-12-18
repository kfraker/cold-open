import { defineConfig, devices } from '@playwright/test';

const RTT = process.env.RTT ?? '0';
export default defineConfig({
	testDir: 'bench',
	timeout: 900_000,
	workers: 1, // one test at a time, so timings don't compete for the CPU
	reporter: [['list']],
	use: { baseURL: 'http://localhost:4318', viewport: { width: 1280, height: 900 } },
	webServer: [
		{
			command: 'npm run build && npm run preview',
			url: 'http://localhost:4318',
			reuseExistingServer: true,
			timeout: 120_000
		},
		{
			command: `node server/relay.ts`,
			url: 'http://localhost:4319/stats',
			env: { RTT },
			reuseExistingServer: false,
			timeout: 30_000
		}
	],
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } }
		},
		{
			name: 'firefox',
			use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 900 } }
		},
		{
			name: 'webkit',
			use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 900 } }
		}
	]
});
