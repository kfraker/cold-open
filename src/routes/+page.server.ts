import { fail } from '@sveltejs/kit';
import { checkTitle, text } from '#lib/project-title.ts';
import type { Actions, PageServerLoad } from './$types';

// The project list (story 1.5). Signed in (hooks.server.ts sends anyone else to the sign-in page),
// so `user` and `projects` are always set here. `now` is the server's clock, so the page first
// draws "2 hours ago" the same on the server and in the browser.
export const load: PageServerLoad = async ({ locals }) => ({
	user: { name: locals.user!.name, email: locals.user!.email },
	projects: await locals.projects!.list(),
	now: Date.now()
});

// Renaming and duplicating a project from its card's menu (story 1.7). Each goes through the
// access module, so someone else's project is "not found" and only the owner can duplicate.
export const actions: Actions = {
	rename: async ({ locals, request }) => {
		const form = await request.formData().catch(() => new FormData());
		const title = checkTitle(text(form.get('title')));
		if (!title.ok) return fail(400, { renameError: title.error });
		await locals.projects!.rename(text(form.get('id')), title.title);
	},
	duplicate: async ({ locals, request }) => {
		const form = await request.formData().catch(() => new FormData());
		const copy = await locals.projects!.duplicate(text(form.get('id')));
		return { copied: copy.title };
	}
};
