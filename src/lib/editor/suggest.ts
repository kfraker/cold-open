// Auto-complete (story 2.5): what to suggest at the end of the line being typed, from the script
// type's lists and what the script already has. Character names suggest the names already used,
// then (V.O.) and the other extensions after a space. Scene headings suggest INT. and the other
// starts, then the locations already used, then times of day after " - ". The most used come
// first (owner's choice, 2026-12-20). The editor shows the list and applies the choice
// (`autocomplete.ts`); this part only works out what's in it.
import type { ScriptType, Suggest } from '../script-type-schema.ts';

/** A line of the script: its element's id and its text. */
export type Line = { type: string; text: string };

/** One suggestion: what the list shows, and what it puts in the line. */
export type Option = {
	label: string;
	/** Replaces the line's text from `from` to its end. */
	text: string;
	/** Stored as the line's extension, apart from its text: (V.O.), for one. */
	extension?: string;
};

export type Suggestions = {
	kind: 'names' | 'extensions' | 'starts' | 'locations' | 'times';
	/** Where in the line's text the part a suggestion replaces starts. */
	from: number;
	options: Option[];
	/**
	 * Whether the first is ready to choose with Enter or Tab. It isn't when what's typed is already
	 * one of them, or nothing has been typed: then Enter and Tab do as usual, and Down picks one.
	 */
	preselect: boolean;
};

/** The longest list shown. */
export const MOST = 8;

/** The element's suggestion rule in the script type, if it has one. */
export function suggestRule(type: ScriptType, id: string): Suggest | undefined {
	const element = type.elements.find((element) => element.id === id);
	return element?.kind === 'text' ? element.suggest : undefined;
}

/**
 * What to suggest with the cursor at the end of line `at`. `extension` is the line's own, and
 * `picked` says a name was just chosen from the list, which then offers the extensions.
 */
export function suggestionsFor(
	type: ScriptType,
	lines: Line[],
	at: number,
	extension: string | null,
	picked = false
): Suggestions | null {
	const line = lines[at]!;
	const rule = suggestRule(type, line.type);
	if (!rule) return null;
	const others = lines.filter((other, index) => index !== at && other.type === line.type);
	return rule.kind === 'characters'
		? forCharacter(rule.extensions, others, line.text, extension, picked)
		: forHeading(rule.starts, rule.times, others, line.text);
}

/** Capitals with single spaces, as names, locations and times are compared and suggested. */
const normal = (text: string) => text.replace(/\s+/g, ' ').trim().toUpperCase();

/** The name in a character line, without an extension typed after it as text. */
const nameIn = (text: string) => normal(text.replace(/\([^)]*\)?\s*$/, ''));

/**
 * Labels by how often they're used, most first, then in `order`, then A to Z. A label in `order`
 * is listed even if unused.
 */
function ranked(used: string[], order: string[] = []): string[] {
	const counts = new Map<string, number>(order.map((label) => [label, 0]));
	for (const label of used) if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
	const place = (label: string) => {
		const index = order.indexOf(label);
		return index === -1 ? order.length : index;
	};
	return [...counts.keys()].sort(
		(a, b) => counts.get(b)! - counts.get(a)! || place(a) - place(b) || a.localeCompare(b)
	);
}

/**
 * The labels that start with what's typed, as suggestions. None when nothing matches, or only
 * what's typed already does.
 */
function offer(
	kind: Suggestions['kind'],
	from: number,
	labels: string[],
	typed: string,
	option: (label: string) => Option
): Suggestions | null {
	const matches = labels.filter((label) => label.startsWith(typed)).slice(0, MOST);
	const exact = matches.includes(typed);
	if (matches.length === 0 || (exact && matches.length === 1)) return null;
	return { kind, from, options: matches.map(option), preselect: !exact };
}

function forCharacter(
	extensions: string[],
	others: Line[],
	text: string,
	extension: string | null,
	picked: boolean
): Suggestions | null {
	const asOption = (label: string) => ({ label: `(${label})`, text: '', extension: label });
	if (picked && !extension && extensions.length > 0)
		return {
			kind: 'extensions',
			from: text.length,
			options: extensions.map(asOption),
			preselect: false
		};

	const from = text.length - text.trimStart().length;
	const typed = text.slice(from).replace(/\s+/g, ' ').toUpperCase();
	if (!typed.trim()) return null;
	const used = ranked(others.map((other) => nameIn(other.text)));
	const named = offer('names', from, used, typed, (label) => ({ label, text: label }));
	if (named || extension) return named;

	// After a name and a space, the extensions; what's typed after the space picks among them.
	const [, head, tail] = /^(.*\S)\s+(\S*)$/.exec(text) ?? [];
	if (head === undefined || tail === undefined) return null;
	const end = head.length;
	if (!tail) {
		if (extensions.length === 0) return null;
		return { kind: 'extensions', from: end, options: extensions.map(asOption), preselect: false };
	}
	// Typed with or without the opening bracket: "(V" or "V". Without it, the letter may be the end
	// of a new name, such as MR. C, so none is ready to choose and Enter keeps it.
	const bracket = tail.startsWith('(');
	const partial = tail.toUpperCase().replace(/^\(/, '');
	const matches = extensions.filter((label) => `${label})`.startsWith(partial));
	const exact = matches.some((label) => partial === label || partial === `${label})`);
	if (matches.length === 0 || (exact && matches.length === 1)) return null;
	const preselect = bracket && !exact;
	return { kind: 'extensions', from: end, options: matches.map(asOption), preselect };
}

/** A scene heading's parts: its start, where its location starts, and its location and time. */
type Heading = { location: string; locationFrom: number; time?: { text: string; from: number } };

/** Splits a scene heading that begins with one of `starts` and a space; otherwise undefined. */
function parseHeading(text: string, starts: string[]): Heading | undefined {
	const start = [...starts]
		.sort((a, b) => b.length - a.length)
		.find(
			(start) =>
				text.slice(0, start.length).toUpperCase() === start && /^\s/.test(text.slice(start.length))
		);
	if (start === undefined) return undefined;
	const rest = text.slice(start.length);
	const locationFrom = start.length + rest.length - rest.trimStart().length;
	const body = text.slice(locationFrom);
	const dash = body.lastIndexOf(' - ');
	if (dash === -1) return { location: body, locationFrom };
	const after = body.slice(dash + 3);
	const from = locationFrom + dash + 3 + after.length - after.trimStart().length;
	return { location: body.slice(0, dash), locationFrom, time: { text: text.slice(from), from } };
}

function forHeading(
	starts: string[],
	times: string[],
	others: Line[],
	text: string
): Suggestions | null {
	const heading = parseHeading(text, starts);
	if (!heading) {
		if (!text.trim() || text !== text.trimStart()) return null;
		return offer('starts', 0, starts, text.toUpperCase(), (label) => ({
			label,
			text: `${label} `
		}));
	}
	const used = others.flatMap((other) => parseHeading(other.text, starts) ?? []);
	const locations = (typed: string) =>
		offer(
			'locations',
			heading.locationFrom,
			ranked(used.map((other) => normal(other.location))),
			typed,
			(label) => ({
				label,
				text: `${label} - `
			})
		);
	if (heading.time) {
		const typed = heading.time.text.toUpperCase();
		if (!typed.trim()) return null;
		const labels = ranked(
			used.map((other) => normal(other.time?.text ?? '')),
			times
		);
		// With no time of day to match, what follows " - " may be a known sub-location, such as
		// HOUSE - KITCHEN.
		return (
			offer('times', heading.time.from, labels, typed, (label) => ({ label, text: label })) ??
			locations(normal(text.slice(heading.locationFrom)))
		);
	}
	const typed = heading.location.toUpperCase();
	if (!typed.trim()) return null;
	return locations(typed);
}
