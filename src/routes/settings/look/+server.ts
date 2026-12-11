import { error } from '@sveltejs/kit';
import { saveLook } from '#lib/server/look.ts';
import type { RequestHandler } from './$types';

// Where the Settings menu saves a signed-in writer's look to their account (story 1.3). A form
// post, so SvelteKit refuses one sent from another site. Signed out, hooks.server.ts answers first.
export const POST: RequestHandler = async (event) => {
	// Anything but a form, such as JSON or no body at all, is a bad request, not a server error
	// (found in review, PR #45).
	const form = await event.request.formData().catch(() => null);
	const look = form?.get('look');
	if (!(await saveLook(event, look))) error(400, 'Not a look');
	return new Response(null, { status: 204 });
};
