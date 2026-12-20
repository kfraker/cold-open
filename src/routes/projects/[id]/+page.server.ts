import { error, fail, redirect } from '@sveltejs/kit';
import { checkTitle, text } from '#lib/project-title.ts';
import { scriptType } from '#lib/script-types.ts';
import type { Actions, PageServerLoad } from './$types';

// A project's page: the script editor (story 2.2). Opening it goes through the access module, so a
// project that isn't the writer's is "not found" (threat T1). Every project is made with a known
// script type (story 1.6), so one that isn't known is an error on our side.
export const load: PageServerLoad = async ({ locals, params }) => {
	const { project, role } = await locals.projects!.open(params.id);
	if (!scriptType(project.scriptType)) error(500, 'This script type isn’t available.');
	return { project: { title: project.title, scriptType: project.scriptType }, role };
};

// Renaming the project (story 1.7), as on the project list, and deleting it (story 1.8), which goes
// back to the list, where it says so and offers Undo.
export const actions: Actions = {
	rename: async ({ locals, params, request }) => {
		const form = await request.formData().catch(() => new FormData());
		const title = checkTitle(text(form.get('title')));
		if (!title.ok) return fail(400, { renameError: title.error });
		await locals.projects!.rename(params.id, title.title);
	},
	delete: async ({ locals, params }) => {
		const { id } = await locals.projects!.trash(params.id);
		redirect(303, `/?deleted=${id}`);
	}
};
