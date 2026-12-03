import { error } from '@sveltejs/kit';
import { APP_ENV } from '$app/env/private';
import type { LayoutServerLoad } from './$types';

// The design mockups (story 0.10). Like the typing benchmark, only the sandbox serves them (local,
// the `dev` preview and CI). The live site answers "not found".
export const load: LayoutServerLoad = () => {
	if (APP_ENV !== 'sandbox') error(404, 'Not found');
};
