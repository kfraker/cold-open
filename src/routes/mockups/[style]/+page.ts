import { error } from '@sveltejs/kit';
import { findLook } from '#lib/design/looks.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const style = findLook(params.style);
	if (!style) error(404, 'Not found');
	return { style };
};
