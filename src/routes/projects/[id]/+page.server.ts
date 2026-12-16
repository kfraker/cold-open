import { fail } from '@sveltejs/kit';
import { checkTitle, text } from '#lib/project-title.ts';
import type { Actions, PageServerLoad } from './$types';

// A project's page. Until the editor (Epic 2) it only shows which project this is. Opening it goes
// through the access module, so a project that isn't the writer's is "not found" (threat T1).
export const load: PageServerLoad = async ({ locals, params }) => {
	const { project, role } = await locals.projects!.open(params.id);
	return { project: { title: project.title, scriptType: project.scriptType }, role };
};

// Renaming the project (story 1.7), as on the project list.
export const actions: Actions = {
	rename: async ({ locals, params, request }) => {
		const form = await request.formData().catch(() => new FormData());
		const title = checkTitle(text(form.get('title')));
		if (!title.ok) return fail(400, { renameError: title.error });
		await locals.projects!.rename(params.id, title.title);
	}
};
