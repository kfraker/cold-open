// Reading the New project form (story 1.6). The title follows the rules in project-title.ts, which
// the Rename dialog (story 1.7) shares.
import { checkTitle, text } from './project-title.ts';
import { SCRIPT_TYPES } from './script-types.ts';

export { BLANK_TITLE, LONG_TITLE, TITLE_MAX } from './project-title.ts';
export const UNKNOWN_TYPE = 'Choose a script type.';

export type NewProjectResult =
	| { ok: true; title: string; scriptType: string }
	| {
			ok: false;
			title: string;
			scriptType: string;
			errors: { title?: string; scriptType?: string };
	  };

/**
 * The form's title, without spaces at either end, and its script type, which must be one of the
 * types available so far; or what's wrong with them, with both as sent, to show again.
 */
export function readNewProject(form: FormData): NewProjectResult {
	const typed = text(form.get('title'));
	const title = checkTitle(typed);
	const scriptType = text(form.get('scriptType'));
	const errors: { title?: string; scriptType?: string } = {};
	if (!title.ok) errors.title = title.error;
	if (!SCRIPT_TYPES.some((type) => type.id === scriptType)) errors.scriptType = UNKNOWN_TYPE;
	if (!title.ok || errors.scriptType) return { ok: false, title: typed, scriptType, errors };
	return { ok: true, title: title.title, scriptType };
}
