import { fail, isHttpError } from '@sveltejs/kit';
import { text } from '#lib/project-title.ts';
import { daysLeft } from '#lib/trash.ts';
import type { Actions, PageServerLoad } from './$types';

// Recently deleted (story 1.8): the writer's own deleted projects, which they can restore for 30
// days from deleting them. Only an owner deletes, so a co-writer's list here is empty. The days
// left are counted on the server's clock, which the delete times come from.
export const load: PageServerLoad = async ({ locals }) => {
	const now = new Date();
	const trashed = await locals.projects!.trashed();
	return {
		projects: trashed.map(({ id, title, scriptType, deletedAt }) => ({
			id,
			title,
			scriptType,
			// At least 1: the database said it's still restorable a moment ago.
			daysLeft: Math.max(1, daysLeft(deletedAt, now))
		}))
	};
};

// Restoring a project, through the access module, so only its owner can, within the 30 days.
export const actions: Actions = {
	restore: async ({ locals, request }) => {
		const form = await request.formData().catch(() => new FormData());
		try {
			const { title } = await locals.projects!.restore(text(form.get('id')));
			return { restored: title };
		} catch (problem) {
			// Its 30 days ran out while the page was open: the page says so, rather than giving way
			// to "not found" (review, PR #53).
			if (isHttpError(problem, 404)) return fail(404, { cantRestore: true });
			throw problem;
		}
	}
};
