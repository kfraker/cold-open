import { error, redirect } from '@sveltejs/kit';
import { returnPath, signInError, signInUrl } from '#lib/server/sign-in.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => ({
	// Only a fixed message chosen by the error's code: never text from the address itself.
	error: signInError(url.searchParams.get('error'))
});

export const actions: Actions = {
	// "Sign in with Google": starts the sign-in, then sends the browser to Google. Google sends it
	// back to Better Auth, which finishes signing in and goes on to the page the writer asked for,
	// or back here with ?error= if it didn't work.
	default: async ({ url, request, locals }) => {
		const returnTo = returnPath(url.searchParams.get('returnTo'));
		const { url: google } = await locals.auth.api.signInSocial({
			body: { provider: 'google', callbackURL: returnTo, errorCallbackURL: signInUrl(returnTo) },
			headers: request.headers
		});
		if (!google) error(500, "Couldn't start signing in.");
		// Only ever to Google's sign-in page: SvelteKit refuses any other site.
		redirect(303, google, { external: ['https://accounts.google.com'] });
	}
};
