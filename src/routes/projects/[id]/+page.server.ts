import { fail, redirect } from '@sveltejs/kit';
import { checkTitle, text } from '#lib/project-title.ts';
import type { Actions, PageServerLoad } from './$types';

// A project's page: the script editor (story 2.2), with the script as saved (story 2.6). Opening
// it goes through the access module, so a project that isn't the writer's is "not found" (threat
// T1). The writer's id picks out their own copy of unsent changes on the device.
export const load: PageServerLoad = async ({ locals, params }) => {
	const { project, role, script } = await locals.projects!.openScript(params.id);
	return {
		project: { title: project.title, scriptType: project.scriptType },
		role,
		script,
		writer: locals.user!.id
	};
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
