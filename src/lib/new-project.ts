// Reading the New project form (story 1.6). The page uses the same limit for the field, and the
// database refuses a blank or overlong title too (projects_title_check), whatever saves it.
import { SCRIPT_TYPES } from './script-types.ts';

/** The longest title, in characters. Long enough for any real title, short enough to show. */
export const TITLE_MAX = 200;

export const BLANK_TITLE = 'Give your project a title.';
export const LONG_TITLE = `Keep the title to ${TITLE_MAX} characters or fewer.`;
export const UNKNOWN_TYPE = 'Choose a script type.';

export type NewProjectResult =
	| { ok: true; title: string; scriptType: string }
	| { ok: false; title: string; errors: { title?: string; scriptType?: string } };

/**
 * The form's title, without spaces at either end, and its script type, which must be one of the
 * types available so far; or what's wrong with them, with the title as typed, to show again.
 */
export function readNewProject(form: FormData): NewProjectResult {
	const typed = form.get('title');
	const title = typeof typed === 'string' ? typed.trim() : '';
	const scriptType = form.get('scriptType');
	const errors: { title?: string; scriptType?: string } = {};
	if (title === '') errors.title = BLANK_TITLE;
	else if (title.length > TITLE_MAX) errors.title = LONG_TITLE;
	if (!SCRIPT_TYPES.some((type) => type.id === scriptType)) errors.scriptType = UNKNOWN_TYPE;
	if (errors.title || errors.scriptType)
		return { ok: false, title: typeof typed === 'string' ? typed : '', errors };
	return { ok: true, title, scriptType: scriptType as string };
}
