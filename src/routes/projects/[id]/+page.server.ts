import type { PageServerLoad } from './$types';

// A project's page. Until the editor (Epic 2) it only shows which project this is. Opening it goes
// through the access module, so a project that isn't the writer's is "not found" (threat T1).
export const load: PageServerLoad = async ({ locals, params }) => {
	const { project, role } = await locals.projects!.open(params.id);
	return { project: { title: project.title, scriptType: project.scriptType }, role };
};
