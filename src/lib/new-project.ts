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
	| {
			ok: false;
			title: string;
			scriptType: string;
			errors: { title?: string; scriptType?: string };
	  };

// A title is one line. Control characters (tabs, line breaks, NUL, which the database can't store
// at all) become spaces. Found in review, PR #50.
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const CONTROL = /[\u0000-\u001f\u007f]/g;

/** A form field's text, or '' when it's missing or a file was sent in its place. */
const text = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value : '');

/**
 * The form's title, without spaces at either end, and its script type, which must be one of the
 * types available so far; or what's wrong with them, with both as sent, to show again.
 */
export function readNewProject(form: FormData): NewProjectResult {
	const typed = text(form.get('title'));
	const title = typed.replace(CONTROL, ' ').trim();
	const scriptType = text(form.get('scriptType'));
	const errors: { title?: string; scriptType?: string } = {};
	if (title === '') errors.title = BLANK_TITLE;
	else if (title.length > TITLE_MAX) errors.title = LONG_TITLE;
	if (!SCRIPT_TYPES.some((type) => type.id === scriptType)) errors.scriptType = UNKNOWN_TYPE;
	if (errors.title || errors.scriptType) return { ok: false, title: typed, scriptType, errors };
	return { ok: true, title, scriptType };
}
