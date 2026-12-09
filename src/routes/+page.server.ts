import type { PageServerLoad } from './$types';

// Signed in (hooks.server.ts sends anyone else to the sign-in page), so `user` is always set here.
export const load: PageServerLoad = ({ locals }) => ({
	user: { name: locals.user!.name, email: locals.user!.email }
});
