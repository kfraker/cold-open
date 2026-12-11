import { fail, redirect } from '@sveltejs/kit';
import { saveLook } from '#lib/server/look.ts';
import { returnPath } from '#lib/server/sign-in.ts';
import type { Actions, PageServerLoad } from './$types';

// The welcome screen (story 1.3). hooks.server.ts sends a signed-in writer here until they've
// chosen a look, remembering the page they were going to; anyone signed out goes to sign-in first.

export const load: PageServerLoad = ({ locals, url }) => {
	const returnTo = returnPath(url.searchParams.get('returnTo'));
	// Shown once per account: after that, straight on, on any device.
	if (locals.user!.look != null) redirect(303, returnTo);
	return { returnTo };
};

export const actions: Actions = {
	default: async (event) => {
		const form = await event.request.formData();
		if (!(await saveLook(event, form.get('look'))))
			return fail(400, { error: 'Choose one of the looks.' });
		const returnTo = form.get('returnTo');
		redirect(303, returnPath(typeof returnTo === 'string' ? returnTo : null));
	}
};
