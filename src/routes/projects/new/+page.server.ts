import { fail, redirect } from '@sveltejs/kit';
import { readNewProject } from '#lib/new-project.ts';
import type { Actions } from './$types';

// Creating a project (story 1.6). Signed in (hooks.server.ts sends anyone else to the sign-in page),
// so `projects` is always set here. The writer becomes the project's owner (projects.ts), then goes
// to the project's page, where the editor will be (Epic 2).
export const actions: Actions = {
	default: async ({ locals, request }) => {
		const form = await request.formData().catch(() => new FormData());
		const result = readNewProject(form);
		if (!result.ok)
			return fail(400, {
				title: result.title,
				scriptType: result.scriptType,
				errors: result.errors
			});
		const project = await locals.projects!.create({
			title: result.title,
			scriptType: result.scriptType
		});
		redirect(303, `/projects/${project.id}`);
	}
};
