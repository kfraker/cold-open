import type { PageServerLoad } from './$types';

// The project list (story 1.5). Signed in (hooks.server.ts sends anyone else to the sign-in page),
// so `user` and `projects` are always set here. `now` is the server's clock, so the page first
// draws "2 hours ago" the same on the server and in the browser.
export const load: PageServerLoad = async ({ locals }) => ({
	user: { name: locals.user!.name, email: locals.user!.email },
	projects: await locals.projects!.list(),
	now: Date.now()
});
