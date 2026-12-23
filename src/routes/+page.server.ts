import { fail, isHttpError } from '@sveltejs/kit';
import { checkTitle, text } from '#lib/project-title.ts';
import type { Actions, PageServerLoad } from './$types';

// The project list (story 1.5). Signed in (hooks.server.ts sends anyone else to the sign-in page),
// so `user` and `projects` are always set here. `now` is the server's clock, so the page first
// draws "2 hours ago" the same on the server and in the browser.
//
// Story 1.8: how many projects are in Recently deleted, for its link. A project deleted from its own
// page comes back here with `?deleted=<id>`, and the list then says so, offering Undo, as it does
// for one deleted from its card.
export const load: PageServerLoad = async ({ locals, url }) => {
	const [trashed, projects, onDevice] = await Promise.all([
		locals.projects!.trashed(),
		locals.projects!.list(),
		locals.projects!.onDevice()
	]);
	const deletedId = url.searchParams.get('deleted');
	const deleted = trashed.find(({ id }) => id === deletedId);
	return {
		user: { id: locals.user!.id, name: locals.user!.name, email: locals.user!.email },
		projects,
		// Story 2.6, threat T14: the writer's copies of unsent changes kept on the device are for
		// these projects only, including a co-writer's in Recently deleted (code review). Any other
		// is for a project they're no longer on, and is forgotten.
		onDevice,
		trashCount: trashed.length,
		deleted: deleted ? { id: deleted.id, title: deleted.title } : null,
		now: Date.now()
	};
};

// Renaming and duplicating a project from its card's menu (story 1.7), and deleting it and undoing
// that (story 1.8). Each goes through the access module, so someone else's project is "not found",
// and only the owner can duplicate, delete or restore.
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
	},
	delete: async ({ locals, request }) => {
		const form = await request.formData().catch(() => new FormData());
		const { id, title } = await locals.projects!.trash(text(form.get('id')));
		return { deleted: { id, title } };
	},
	restore: async ({ locals, request }) => {
		const form = await request.formData().catch(() => new FormData());
		try {
			const { id, title } = await locals.projects!.restore(text(form.get('id')));
			return { restored: { id, title } };
		} catch (problem) {
			// Its 30 days ran out while the page was open: the page says so, rather than giving way
			// to "not found" (review, PR #53).
			if (isHttpError(problem, 404)) return fail(404, { cantRestore: true });
			throw problem;
		}
	}
};
