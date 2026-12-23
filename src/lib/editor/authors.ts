// Who wrote what in a script (story 2.6, for compare in 7.3). The server keeps it alongside the
// saved copy, so folding older changes into the copy doesn't lose it (spike 2.S). It's a list of
// stretches of the script, each with its writer, moved along by every change: text a change adds is
// its writer's, and text it removes goes from the list. Changing an element's type adds no text,
// so leaves it as it was.
import type { StepMap } from '@tiptap/pm/transform';

/** A stretch of the script, from one position up to (not including) another, and who wrote it. */
export interface Span {
	from: number;
	to: number;
	by: string;
}

/** Who wrote what after a change by `by`, given the change's step map. */
export function mapAuthors(spans: readonly Span[], map: StepMap, by: string): Span[] {
	const added: Span[] = [];
	map.forEach((_oldStart, _oldEnd, from, to) => {
		if (to > from) added.push({ from, to, by });
	});
	const kept: Span[] = [];
	for (const span of spans) {
		// Text added just before or just after a stretch isn't part of it.
		const from = map.map(span.from, 1);
		const to = map.map(span.to, -1);
		kept.push(...without({ from, to, by: span.by }, added));
	}
	return tidy([...kept, ...added]);
}

/** Who wrote what after every map in `mapping`, all made by `by`. */
export function mapAuthorsThrough(spans: readonly Span[], maps: readonly StepMap[], by: string) {
	return maps.reduce((result, map) => mapAuthors(result, map, by), spans as Span[]);
}

/** The part of `span` outside every stretch in `holes`, which are in order and don't overlap. */
function without(span: Span, holes: readonly Span[]): Span[] {
	const parts: Span[] = [];
	let from = span.from;
	for (const hole of holes) {
		if (hole.to <= from || hole.from >= span.to) continue;
		parts.push({ from, to: hole.from, by: span.by });
		from = hole.to;
	}
	parts.push({ from, to: span.to, by: span.by });
	// Empty ones, such as a stretch that was deleted, are dropped by tidy().
	return parts;
}

/** In order, with neighbours by the same writer joined into one. */
function tidy(spans: Span[]): Span[] {
	const sorted = spans.sort((a, b) => a.from - b.from);
	const result: Span[] = [];
	for (const span of sorted) {
		if (span.to <= span.from) continue;
		const last = result.at(-1);
		if (last && last.by === span.by && last.to === span.from) last.to = span.to;
		else result.push({ ...span });
	}
	return result;
}

/** Who wrote the text at `pos` (the character just after it), if anyone. */
export function authorAt(spans: readonly Span[], pos: number): string | undefined {
	return spans.find((span) => span.from <= pos && pos < span.to)?.by;
}

/** Whether a value read back from the database is a list of stretches. */
export function isAuthors(value: unknown): value is Span[] {
	return (
		Array.isArray(value) &&
		value.every(
			(span: Partial<Span>) =>
				typeof span === 'object' &&
				span !== null &&
				Number.isInteger(span.from) &&
				Number.isInteger(span.to) &&
				typeof span.by === 'string'
		)
	);
}
