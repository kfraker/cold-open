import { APP_ENV } from '$app/env/private';
import type { LayoutServerLoad } from './$types';

// `sandbox` is passed from the server, not declared public in src/env.ts: SvelteKit checks a public
// setting whenever its tools load (Vitest included), so unit tests would need settings too.
// `preferences` are the writer's look, theme and panels, read in hooks.server.ts. `signedIn` tells
// the page to save a look chosen in Settings to the account too (story 1.3).
export const load: LayoutServerLoad = ({ locals }) => ({
	sandbox: APP_ENV === 'sandbox',
	preferences: locals.preferences,
	signedIn: locals.user !== null
});
