// A project's title: the rules for the New project form (story 1.6) and the Rename dialog (story
// 1.7), and the title a copy gets. The pages use the same limit for the field, and the database
// refuses a blank or overlong title too (projects_title_check), whatever saves it.

/** The longest title, in characters. Long enough for any real title, short enough to show. */
export const TITLE_MAX = 200;

export const BLANK_TITLE = 'Give your project a title.';
export const LONG_TITLE = `Keep the title to ${TITLE_MAX} characters or fewer.`;

/** What a copy's title ends with (story 1.7). */
export const COPY_SUFFIX = ' (copy)';

export type TitleResult = { ok: true; title: string } | { ok: false; error: string };

// A title is one line. Control characters (tabs, line breaks, NUL, which the database can't store
// at all) become spaces. Found in review, PR #50.
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const CONTROL = /[\u0000-\u001f\u007f]/g;

/** A form field's text, or '' when it's missing or a file was sent in its place. */
export const text = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value : '');

/** The title as typed, without spaces at either end; or why it's refused. */
export function checkTitle(typed: string): TitleResult {
	const title = typed.replace(CONTROL, ' ').trim();
	if (title === '') return { ok: false, error: BLANK_TITLE };
	if (title.length > TITLE_MAX) return { ok: false, error: LONG_TITLE };
	return { ok: true, title };
}

/**
 * A copy's title: "<title> (copy)". A title too long for that is shortened first, so the copy's
 * title is still one the Rename dialog accepts as it is. It's cut between characters as a reader
 * sees them, never through an emoji, a flag or a letter with its accent (review, PR #52).
 */
export function copyTitle(title: string): string {
	const room = TITLE_MAX - COPY_SUFFIX.length;
	if (title.length <= room) return title + COPY_SUFFIX;
	let start = '';
	for (const { segment } of new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(title)) {
		if (start.length + segment.length > room) break;
		start += segment;
	}
	return start.trimEnd() + COPY_SUFFIX;
}
