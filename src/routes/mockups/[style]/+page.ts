import { error } from '@sveltejs/kit';
import { mockupStyle } from '#lib/design/mockup-styles.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const style = mockupStyle(params.style);
	if (!style) error(404, 'Not found');
	return { style };
};
