// The script-type format (decision log, 2026-11-03: script types are data). Every type, built in or
// a writer's own (Epic 5), is a definition in this format, checked by `checkScriptType`. The editor,
// the layout engine (Epic 3) and export all read the same definition.
//
// Everything sits on one fixed grid (architecture.md): 12pt Courier Prime, 10 characters per inch
// and 6 lines per inch, on US Letter. So every measurement must be a whole number of characters
// (a multiple of 0.1 inch) or lines (a multiple of 1/6 inch for the top and bottom margins).
import { z } from 'zod';

export const CHARACTERS_PER_INCH = 10;
export const LINES_PER_INCH = 6;
const PAGE_SIZES = { letter: { width: 8.5, height: 11 } } as const;

const ID = /^[a-z][A-Za-z0-9]*$/;
const id = z
	.string()
	.regex(
		ID,
		'Use letters and digits only, starting with a lower-case letter, such as "sceneHeading".'
	);
/**
 * Text that isn't blank and has no spaces at either end. It's refused rather than trimmed, so the
 * checked definition and the one the app uses are always the same.
 */
const words = (blank: string, most: number) =>
	z
		.string()
		.max(most, `Keep it to ${most} characters.`)
		.superRefine((text, context) => {
			if (!text.trim()) context.addIssue({ code: 'custom', message: blank });
			else if (text !== text.trim())
				context.addIssue({ code: 'custom', message: 'Take out the spaces at the start or end.' });
		});
const name = words('Give it a name.', 60);
const note = words('Write the note, or leave it out.', 300);

/** A message for a field that's there but wrong; a missing one says so (see `checkScriptType`). */
const unlessMissing = (message: string) => (issue: { input?: unknown }) =>
	issue.input === undefined ? undefined : message;

/** True if `inches` is a whole number of steps of 1/`per` inch. */
const onGrid = (inches: number, per: number) =>
	Math.abs(inches * per - Math.round(inches * per)) < 1e-9;
const across = (what: string, least = 0) =>
	z
		.number()
		.min(least, least ? `${what} must be more than 0.` : `${what} can't be negative.`)
		.refine((inches) => onGrid(inches, CHARACTERS_PER_INCH), {
			message: `${what} must be a whole number of characters: a multiple of 0.1 inch.`
		});
const down = (what: string) =>
	z
		.number()
		.min(0, `${what} can't be negative.`)
		.refine((inches) => onGrid(inches, LINES_PER_INCH), {
			message: `${what} must be a whole number of lines: a multiple of 1/6 inch.`
		});

/**
 * What Enter and Tab do in an element (story 2.3), as the ids of the elements they make. Enter at
 * the end of a line starts a new line; on an empty line, Enter, Tab and Shift+Tab change it; Tab at
 * the end of a line with text can start a new line too. Enter in the middle of a line splits it,
 * and both halves keep their element. Without `emptyEnter`, Enter on an empty line starts a new
 * line as at the end of one; without a Tab rule, Tab does nothing.
 */
const keys = z.strictObject({
	enter: id,
	emptyEnter: id.optional(),
	tab: id.optional(),
	shiftTab: id.optional(),
	tabAtEnd: id.optional()
});
type Keys = z.infer<typeof keys>;
/** Each rule's key, in words, for messages. */
const KEY_NAMES: Record<keyof Keys, string> = {
	enter: 'Enter',
	emptyEnter: 'Enter on an empty line',
	tab: 'Tab on an empty line',
	shiftTab: 'Shift+Tab on an empty line',
	tabAtEnd: 'Tab at the end of a line'
};
/** The rules that change an empty line, so they must change it to another element. */
const CHANGES_EMPTY_LINE = ['emptyEnter', 'tab', 'shiftTab'] as const;

/** One word or abbreviation with no spaces, such as `INT.` or `V.O.`. */
const token = (what: string, most: number) =>
	// Spaces at either end have their own message (`words`).
	capitals(
		words(`Write the ${what}.`, most).refine((text) => !/\s/.test(text.trim()), {
			message: `Write the ${what} without spaces.`
		}),
		what
	);

/** Suggestions are in capitals, as what's typed is compared in capitals. */
const capitals = (text: z.ZodType<string>, what: string) =>
	text.refine((text) => text === text.toUpperCase(), {
		message: `Write the ${what} in capitals.`
	});

/** A list of suggestions, each listed once, as the editor's list tells them apart by their text. */
const once = <T extends z.ZodType<string>>(item: T) =>
	z.array(item).superRefine((list, context) =>
		list.forEach((text, index) => {
			if (list.indexOf(text) < index)
				context.addIssue({
					code: 'custom',
					path: [index],
					message: `"${text}" is listed already.`
				});
		})
	);

/**
 * What auto-complete suggests in an element (story 2.5). In character names: the names already in
 * the script, then these extensions, shown in brackets after the name and stored apart from it. In
 * scene headings: these starts, then the locations already in the script, then these times of day
 * and the ones already used.
 */
const suggest = z.discriminatedUnion(
	'kind',
	[
		z.strictObject({
			kind: z.literal('characters'),
			extensions: once(
				token('extension', 20).refine((text) => !/[()]/.test(text), {
					message: 'Write the extension without brackets: they are added around it.'
				})
			).max(8, 'List 8 extensions at most.')
		}),
		z.strictObject({
			kind: z.literal('sceneHeadings'),
			starts: once(token('start', 20))
				.min(1, 'List at least one start, such as "INT.".')
				.max(8, 'List 8 starts at most.'),
			times: once(capitals(words('Write the time of day.', 40), 'time of day')).max(
				20,
				'List 20 times at most.'
			)
		})
	],
	{
		error: (issue) =>
			Object(issue.input) === issue.input && !('kind' in Object(issue.input))
				? 'This is missing: "characters" or "sceneHeadings".'
				: 'Each suggestion kind must be "characters" or "sceneHeadings".'
	}
);

const textElement = z.strictObject({
	kind: z.literal('text'),
	id,
	name,
	/** Inches from the left margin. */
	left: across('The left indent'),
	/** Inches. Left out, the element runs to the right margin. */
	width: across('The width', 0.1).optional(),
	align: z.enum(['left', 'center', 'right']),
	/** `upper` shows and prints the text in capitals; the text is stored as written. */
	caps: z.enum(['upper', 'asWritten']),
	/** Blank lines before the element. */
	spaceBefore: z
		.int('Use a whole number of blank lines.')
		.min(0)
		.max(3, 'Use 3 blank lines at most.'),
	keys,
	suggest: suggest.optional(),
	note: note.optional()
});

/**
 * A forced page break: an element with no text, after which a new page starts. Its id is always
 * `pageBreak`, the name the editor gives it.
 */
const pageBreakElement = z.strictObject({
	kind: z.literal('pageBreak'),
	id: z.literal('pageBreak', {
		error: unlessMissing('A page break\'s id must be "pageBreak".')
	}),
	name,
	note: note.optional()
});

const element = z.discriminatedUnion('kind', [textElement, pageBreakElement], {
	error: (issue) =>
		Object(issue.input) === issue.input && !('kind' in Object(issue.input))
			? 'This is missing: "text" or "pageBreak".'
			: 'Each element\'s kind must be "text" or "pageBreak".'
});

export const scriptTypeSchema = z
	.strictObject({
		id: z
			.string()
			.regex(/^[a-z][a-z0-9-]*$/, 'Use lower-case letters, digits and hyphens, such as "feature".'),
		name,
		summary: words('Give it a one-line summary.', 120),
		/** The formatting guide the type follows (risk R4: one public guide per built-in type). */
		source: z.strictObject({
			title: words('Give the title of the guide.', 120),
			by: words('Say who wrote or published the guide.', 120),
			url: z.url({ protocol: /^https$/, error: unlessMissing('Use a full https:// address.') })
		}),
		page: z.strictObject({
			size: z.enum(Object.keys(PAGE_SIZES) as ['letter']),
			margins: z.strictObject({
				top: down('The top margin'),
				bottom: down('The bottom margin'),
				left: across('The left margin'),
				right: across('The right margin')
			})
		}),
		/** The element a new, empty script starts with. */
		start: id,
		elements: z.array(element).min(1, 'List at least one element.')
	})
	.superRefine((type, context) => {
		// In whole characters and lines, so values on the grid compare exactly.
		const page = PAGE_SIZES[type.page.size];
		const { top, bottom, left, right } = type.page.margins;
		const textWidth = characters(page.width) - characters(left) - characters(right);
		const textHeight = lines(page.height) - lines(top) - lines(bottom);
		if (textWidth < CHARACTERS_PER_INCH)
			context.addIssue({
				code: 'custom',
				path: ['page', 'margins'],
				message: `The left and right margins leave ${inches(textWidth / CHARACTERS_PER_INCH)} for text; leave at least 1 inch.`
			});
		if (textHeight < LINES_PER_INCH)
			context.addIssue({
				code: 'custom',
				path: ['page', 'margins'],
				message: `The top and bottom margins leave ${inches(textHeight / LINES_PER_INCH)} for text; leave at least 1 inch.`
			});

		const seen = new Set<string>();
		type.elements.forEach((element, index) => {
			if (seen.has(element.id))
				context.addIssue({
					code: 'custom',
					path: ['elements', index, 'id'],
					message: `Another element already has the id "${element.id}".`
				});
			seen.add(element.id);
			if (element.kind === 'text') checkKeys(type, element, index, context);
			if (element.kind !== 'text' || textWidth < CHARACTERS_PER_INCH) return;
			const wide = `the text is ${inches(textWidth / CHARACTERS_PER_INCH)} wide`;
			const indent = characters(element.left);
			if (element.width === undefined) {
				if (indent >= textWidth)
					context.addIssue({
						code: 'custom',
						path: ['elements', index, 'left'],
						message: `"${element.name}" starts at or past the right margin: it's indented ${inches(element.left)}, but ${wide}.`
					});
			} else if (indent + characters(element.width) > textWidth)
				context.addIssue({
					code: 'custom',
					path: ['elements', index, 'width'],
					message: `"${element.name}" runs past the right margin: it ends ${inches((indent + characters(element.width)) / CHARACTERS_PER_INCH)} from the left margin, but ${wide}.`
				});
		});

		if (!ID.test(type.start)) return; // already said
		const start = type.elements.find((element) => element.id === type.start);
		if (!start || start.kind !== 'text')
			context.addIssue({
				code: 'custom',
				path: ['start'],
				message: start
					? `A script can't start with "${start.name}": choose an element that holds text.`
					: `There's no element with the id "${type.start}" to start with.`
			});
	});

/** Each of an element's Enter and Tab rules must make another element that holds text. */
function checkKeys(
	type: { elements: { kind: string; id: string; name: string }[] },
	element: { id: string; name: string; keys: Keys },
	index: number,
	context: z.RefinementCtx
) {
	for (const [rule, target] of Object.entries(element.keys) as [keyof Keys, string][]) {
		const path = ['elements', index, 'keys', rule];
		const key = KEY_NAMES[rule];
		const made = type.elements.find((other) => other.id === target);
		if (!made)
			context.addIssue({
				code: 'custom',
				path,
				message: `There's no element with the id "${target}" for ${key} to make.`
			});
		else if (made.kind !== 'text')
			context.addIssue({
				code: 'custom',
				path,
				message: `${key} can't make "${made.name}": choose an element that holds text.`
			});
		else if (target === element.id && (CHANGES_EMPTY_LINE as readonly string[]).includes(rule))
			context.addIssue({
				code: 'custom',
				path,
				message: `${key} must change "${element.name}" to another element.`
			});
	}
}

export type ScriptType = z.infer<typeof scriptTypeSchema>;
export type ScriptElement = ScriptType['elements'][number];
export type TextElement = Extract<ScriptElement, { kind: 'text' }>;
export type Suggest = NonNullable<TextElement['suggest']>;

export type CheckResult = { ok: true; type: ScriptType } | { ok: false; errors: string[] };

/**
 * Checks a script-type definition against the format. A broken one gives every problem found, each
 * starting with where it is, such as `elements[4] ("Dialogue").width: …`.
 */
export function checkScriptType(definition: unknown): CheckResult {
	const result = scriptTypeSchema.safeParse(definition, {
		error: (issue) => (issue.input === undefined ? 'This is missing.' : undefined)
	});
	if (result.success) return { ok: true, type: result.data };
	return {
		ok: false,
		errors: result.error.issues.map((issue) => `${where(definition, issue.path)}: ${issue.message}`)
	};
}

/** How many characters fit on one line of a text element. */
export function charactersPerLine(type: ScriptType, element: TextElement): number {
	const { width } = PAGE_SIZES[type.page.size];
	const { left, right } = type.page.margins;
	if (element.width !== undefined) return characters(element.width);
	return characters(width) - characters(left) - characters(right) - characters(element.left);
}

/** How many lines fit on a page. */
export function linesPerPage(type: ScriptType): number {
	const { height } = PAGE_SIZES[type.page.size];
	return lines(height) - lines(type.page.margins.top) - lines(type.page.margins.bottom);
}

const characters = (inches: number) => Math.round(inches * CHARACTERS_PER_INCH);
const lines = (inches: number) => Math.round(inches * LINES_PER_INCH);
function inches(value: number): string {
	const shown = +value.toFixed(2);
	return `${shown} inch${shown === 1 ? '' : 'es'}`;
}

/** A path such as `elements[2] ("Dialogue").width`, naming the element when it has a name. */
function where(definition: unknown, path: PropertyKey[]): string {
	if (path.length === 0) return 'The definition';
	let text = '';
	let at: unknown = definition;
	for (const key of path) {
		at = Object(at)[key];
		if (typeof key !== 'number') text += text ? `.${String(key)}` : String(key);
		else {
			const named: unknown = Object(at).name;
			text +=
				typeof named === 'string' && named.trim()
					? `[${key}] (${JSON.stringify(named)})`
					: `[${key}]`;
		}
	}
	return text;
}
