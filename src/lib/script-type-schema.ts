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
const name = z.string().trim().min(1, 'Give it a name.').max(60, 'Keep it to 60 characters.');
const note = z.string().trim().min(1).max(300, 'Keep it to 300 characters.');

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
	note: note.optional()
});

/** A forced page break: an element with no text, after which a new page starts. */
const pageBreakElement = z.strictObject({
	kind: z.literal('pageBreak'),
	id,
	name,
	note: note.optional()
});

const element = z.discriminatedUnion('kind', [textElement, pageBreakElement], {
	error: 'Each element\'s kind must be "text" or "pageBreak".'
});

export const scriptTypeSchema = z
	.strictObject({
		id: z
			.string()
			.regex(/^[a-z][a-z0-9-]*$/, 'Use lower-case letters, digits and hyphens, such as "feature".'),
		name,
		summary: z
			.string()
			.trim()
			.min(1, 'Give it a one-line summary.')
			.max(120, 'Keep it to 120 characters.'),
		/** The formatting guide the type follows (risk R4: one public guide per built-in type). */
		source: z.strictObject({
			title: name,
			by: name,
			url: z.url({ protocol: /^https$/, error: 'Use a full https:// address.' })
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
		const page = PAGE_SIZES[type.page.size];
		const { top, bottom, left, right } = type.page.margins;
		const textWidth = page.width - left - right;
		if (textWidth < 1)
			context.addIssue({
				code: 'custom',
				path: ['page', 'margins'],
				message: `The left and right margins leave ${inches(textWidth)} for text; leave at least 1 inch.`
			});
		if (page.height - top - bottom < 1)
			context.addIssue({
				code: 'custom',
				path: ['page', 'margins'],
				message: `The top and bottom margins leave ${inches(page.height - top - bottom)} for text; leave at least 1 inch.`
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
			if (element.kind !== 'text' || textWidth < 1) return;
			const end = element.left + (element.width ?? 0);
			if (element.left >= textWidth || end > textWidth + 1e-9)
				context.addIssue({
					code: 'custom',
					path: ['elements', index, element.width === undefined ? 'left' : 'width'],
					message: `"${element.name}" runs past the right margin: it ends ${inches(Math.max(end, element.left))} from the left margin, but the text is ${inches(textWidth)} wide.`
				});
		});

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

export type ScriptType = z.infer<typeof scriptTypeSchema>;
export type ScriptElement = ScriptType['elements'][number];
export type TextElement = Extract<ScriptElement, { kind: 'text' }>;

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
	const inchesWide = element.width ?? width - left - right - element.left;
	return Math.round(inchesWide * CHARACTERS_PER_INCH);
}

/** How many lines fit on a page. */
export function linesPerPage(type: ScriptType): number {
	const { height } = PAGE_SIZES[type.page.size];
	return Math.round((height - type.page.margins.top - type.page.margins.bottom) * LINES_PER_INCH);
}

const inches = (value: number) => `${+value.toFixed(2)} inch${value === 1 ? '' : 'es'}`;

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
