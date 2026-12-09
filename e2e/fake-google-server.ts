// Loaded into the app's server for the browser tests only (playwright.config.ts, through
// NODE_OPTIONS), never into the app itself. It answers Google's token exchange with the fake in
// fake-google.ts, so the real sign-in code runs without a real Google account.
import { withFakeGoogle } from './fake-google.ts';

if (process.env.APP_ENV !== 'sandbox') throw new Error('The fake Google is for the sandbox only.');
globalThis.fetch = withFakeGoogle(globalThis.fetch);
