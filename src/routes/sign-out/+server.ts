import { redirect } from '@sveltejs/kit';
import { SIGN_IN_PATH } from '#lib/server/sign-in.ts';
import type { RequestHandler } from './$types';

// "Sign out" (story 1.2). Ends the session on the server, so the cookie stops working even if a
// copy of it survives somewhere, clears it from the browser, and goes to the sign-in page. Only a
// form post from this site gets here: SvelteKit refuses form posts from other sites.
export const POST: RequestHandler = async ({ request, locals }) => {
	await locals.auth.api.signOut({ headers: request.headers });
	redirect(303, SIGN_IN_PATH);
};
