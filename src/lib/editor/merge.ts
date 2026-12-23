// Merging two copies of a script (story 2.7), beyond what ProseMirror's own collaboration does.
//
// The editor builds its unsent changes on the server's when the server answers "behind"
// (saving.ts). Two things are added here:
// - What the writer loses in such a merge: text they typed into lines the other copy deleted
//   can't be kept (spike 2.S). It's found exactly as ProseMirror's collaboration re-bases, and
//   listed for the writer, so nothing is lost silently (decision log, 2026-12-18).
// - The changes between two copies of a script, when the server no longer keeps the changes in
//   between: they were folded into its saved copy while this device was offline for long. The
//   editor builds on those as on any other changes.
import { Fragment, Slice, type Node as PmNode } from '@tiptap/pm/model';
import { AttrStep, ReplaceStep, Step, Transform, type Mapping } from '@tiptap/pm/transform';
import { MAX_SCRIPT_SIZE, MAX_STEPS } from './script-doc.ts';

/** A mapping, with the method prosemirror-collab uses to pair a step with its undoing. */
type MirroredMapping = Mapping & { setMirror(n: number, m: number): void };

/**
 * The most pairs of elements compared to match up the elements two copies share, past those they
 * share at the start and the end. Past that, the elements in between are replaced as a whole: the
 * merge still keeps everything it can't place, and lists it.
 */
export const MATCH_LIMIT = 4_000_000;

/**
 * Steps that turn script `from` into script `to`: elements both have are kept, an element changed
 * in both has its text changed where they differ, and its type or extension set, and the rest are
 * replaced. Changes to the writer's own copy build on these as on anyone else's.
 */
export function diffSteps(from: PmNode, to: PmNode): Step[] {
	const a = children(from);
	const b = children(to);
	let start = 0;
	while (start < a.length && start < b.length && a[start]!.eq(b[start]!)) start++;
	let endA = a.length;
	let endB = b.length;
	while (endA > start && endB > start && a[endA - 1]!.eq(b[endB - 1]!)) {
		endA--;
		endB--;
	}
	const positions = [0];
	for (const node of a) positions.push(positions.at(-1)! + node.nodeSize);

	// The stretches between elements both copies have, from the last, so each step's positions are
	// still those of `from`.
	const shared = [...match(a, b, start, endA, endB), [endA, endB] as const];
	const gaps: { a: number; lengthA: number; b: number; lengthB: number }[] = [];
	let i = start;
	let j = start;
	for (const [nextA, nextB] of shared) {
		if (nextA > i || nextB > j) gaps.push({ a: i, lengthA: nextA - i, b: j, lengthB: nextB - j });
		i = nextA + 1;
		j = nextB + 1;
	}
	const steps: Step[] = [];
	for (const gap of gaps.reverse()) {
		if (gap.lengthA === gap.lengthB) {
			for (let k = gap.lengthA - 1; k >= 0; k--) {
				const x = a[gap.a + k]!;
				const y = b[gap.b + k]!;
				const at = positions[gap.a + k]!;
				if (x.type === y.type) steps.push(...elementSteps(at, x, y));
				else steps.push(replace(at, at + x.nodeSize, [y]));
			}
		} else {
			const nodes = b.slice(gap.b, gap.b + gap.lengthB);
			steps.push(replace(positions[gap.a]!, positions[gap.a + gap.lengthA]!, nodes));
		}
	}
	return steps;
}

/** The script's elements, in order. */
function children(doc: PmNode): PmNode[] {
	const nodes: PmNode[] = [];
	doc.forEach((node) => nodes.push(node));
	return nodes;
}

/** A step replacing a stretch of the script's elements with others. */
function replace(from: number, to: number, nodes: PmNode[]): ReplaceStep {
	return new ReplaceStep(from, to, new Slice(Fragment.fromArray(nodes), 0, 0));
}

/** Steps that change one element, at `at`, into another of the same kind. */
function elementSteps(at: number, x: PmNode, y: PmNode): Step[] {
	const steps: Step[] = [];
	const start = x.content.findDiffStart(y.content);
	if (start !== null) {
		let { a: endX, b: endY } = x.content.findDiffEnd(y.content)!;
		// Repeated text can make the two ends cross: the change is then measured from the start.
		const overlap = start - Math.min(endX, endY);
		if (overlap > 0) {
			endX += overlap;
			endY += overlap;
		}
		const slice = new Slice(y.content.cut(start, endY), 0, 0);
		steps.push(new ReplaceStep(at + 1 + start, at + 1 + endX, slice));
	}
	for (const [name, value] of Object.entries(y.attrs))
		if (JSON.stringify(x.attrs[name]) !== JSON.stringify(value))
			steps.push(new AttrStep(at, name, value));
	return steps;
}

/**
 * The elements two copies share between `start` and their ends, as pairs of indexes in order: the
 * longest such list. Past MATCH_LIMIT pairs to compare, none.
 */
function match(
	a: PmNode[],
	b: PmNode[],
	start: number,
	endA: number,
	endB: number
): (readonly [number, number])[] {
	const n = endA - start;
	const m = endB - start;
	if (n === 0 || m === 0 || n * m > MATCH_LIMIT) return [];
	// Each element as a number, the same for elements that are the same.
	const ids = new Map<string, number>();
	const id = (node: PmNode) => {
		const key = JSON.stringify(node.toJSON());
		let found = ids.get(key);
		if (found === undefined) ids.set(key, (found = ids.size));
		return found;
	};
	const x = a.slice(start, endA).map(id);
	const y = b.slice(start, endB).map(id);
	// The longest list shared by the ends of both, from each pair of places.
	const longest = new Uint32Array((n + 1) * (m + 1));
	const at = (i: number, j: number) => i * (m + 1) + j;
	for (let i = n - 1; i >= 0; i--)
		for (let j = m - 1; j >= 0; j--)
			longest[at(i, j)] =
				x[i] === y[j]
					? longest[at(i + 1, j + 1)]! + 1
					: Math.max(longest[at(i + 1, j)]!, longest[at(i, j + 1)]!);
	const pairs: (readonly [number, number])[] = [];
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (x[i] === y[j]) {
			pairs.push([start + i, start + j]);
			i++;
			j++;
		} else if (longest[at(i + 1, j)]! >= longest[at(i, j + 1)]!) i++;
		else j++;
	}
	return pairs;
}

/**
 * The text the writer typed that a merge can't keep: their unsent changes `own`, built on `base`,
 * re-based on others' changes `remote` built on the same, as ProseMirror's collaboration does.
 * Text inside what the others deleted is lost, as is a change that no longer applies. Each piece is
 * text the writer had in a row, with a new line between elements. Text they typed and then deleted
 * themselves isn't listed.
 */
export function lostInMerge(base: PmNode, own: readonly Step[], remote: readonly Step[]): string[] {
	// The writer's copy, what undoes each of their changes, and where their own typing is in it.
	let doc = base;
	const inverted: Step[] = [];
	let typed: { from: number; to: number }[] = [];
	for (const step of own) {
		let result: ReturnType<Step['apply']>;
		try {
			result = step.apply(doc);
		} catch {
			return [];
		}
		if (!result.doc) return [];
		inverted.push(step.invert(doc));
		const map = step.getMap();
		typed = typed
			.map((range) => ({ from: map.map(range.from, 1), to: map.map(range.to, -1) }))
			.filter((range) => range.to > range.from);
		map.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
			if (newEnd > newStart) typed.push({ from: newStart, to: newEnd });
		});
		doc = result.doc;
	}
	// Re-based as prosemirror-collab's rebaseSteps does: undo the writer's changes, apply the
	// others', then each of the writer's again, mapped, if it still applies.
	const transform = new Transform(doc);
	for (let k = inverted.length - 1; k >= 0; k--) transform.step(inverted[k]!);
	for (const step of remote) transform.step(step);
	for (let k = 0, mapFrom = own.length; k < own.length; k++) {
		const mapped = own[k]!.map(transform.mapping.slice(mapFrom));
		mapFrom--;
		if (mapped && !transform.maybeStep(mapped).failed)
			(transform.mapping as MirroredMapping).setMirror(mapFrom, transform.steps.length - 1);
	}
	// Each character the writer typed is lost if it maps to nothing in the merged script.
	const lost: { from: number; to: number }[] = [];
	for (const range of merged(typed)) {
		doc.nodesBetween(range.from, range.to, (node, pos) => {
			if (!node.isText) return;
			const from = Math.max(pos, range.from);
			const to = Math.min(pos + node.nodeSize, range.to);
			for (let p = from; p < to; p++) {
				if (!transform.mapping.mapResult(p, 1).deletedAfter) continue;
				const last = lost.at(-1);
				if (last && last.to === p) last.to = p + 1;
				else lost.push({ from: p, to: p + 1 });
			}
		});
	}
	// Pieces with nothing between them but the end of an element are one.
	const pieces: { from: number; to: number }[] = [];
	for (const range of lost) {
		const last = pieces.at(-1);
		if (last && doc.textBetween(last.to, range.from) === '') last.to = range.to;
		else pieces.push({ ...range });
	}
	return pieces.map((piece) => doc.textBetween(piece.from, piece.to, '\n'));
}

/**
 * Lost text cut to what a save may carry (code review): at most MAX_STEPS pieces, the last holding
 * any beyond, a new line between each, and MAX_SCRIPT_SIZE characters in all, far more than a
 * long script. The server refuses more, which would leave saving stuck for good.
 */
export function capLost(lost: readonly string[]): string[] {
	const pieces =
		lost.length > MAX_STEPS
			? [...lost.slice(0, MAX_STEPS - 1), lost.slice(MAX_STEPS - 1).join('\n')]
			: [...lost];
	let room = MAX_SCRIPT_SIZE;
	const capped: string[] = [];
	for (const piece of pieces) {
		if (room <= 0) break;
		capped.push(piece.slice(0, room));
		room -= piece.length;
	}
	return capped;
}

/** Ranges in order, with those that touch or overlap made one. */
function merged(ranges: { from: number; to: number }[]): { from: number; to: number }[] {
	const sorted = [...ranges].sort((x, y) => x.from - y.from);
	const result: { from: number; to: number }[] = [];
	for (const range of sorted) {
		const last = result.at(-1);
		if (last && range.from <= last.to) last.to = Math.max(last.to, range.to);
		else result.push({ ...range });
	}
	return result;
}
