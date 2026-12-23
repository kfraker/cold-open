import { Fragment, Slice, type Node as PmNode } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import { ReplaceStep, Step, Transform } from '@tiptap/pm/transform';
import { collab, receiveTransaction, sendableSteps } from 'prosemirror-collab';
import { describe, expect, it } from 'vitest';
import { scriptType } from '../script-types.ts';
import { capLost, diffSteps, lostInMerge, MATCH_LIMIT } from './merge.ts';
import { MAX_SCRIPT_SIZE, MAX_STEPS, scriptSchema } from './script-doc.ts';

// Merging (story 2.7): the changes between two copies of a script, and what a merge can't keep.

const feature = scriptType('feature')!;
const schema = scriptSchema(feature);

type Line = string | [type: string, text: string, extension?: string] | 'pageBreak';

/** A script from its lines: action by default, or [type, text, extension], or a page break. */
function script(...lines: Line[]): PmNode {
	return schema.nodeFromJSON({
		type: 'doc',
		content: lines.map((line) => {
			if (line === 'pageBreak') return { type: 'pageBreak' };
			const [type, text, extension] = typeof line === 'string' ? ['action', line] : line;
			return {
				type: 'element',
				attrs: { type, ...(extension ? { extension } : {}) },
				content: text ? [{ type: 'text', text }] : []
			};
		})
	});
}

/** The position just inside line `index` (from 0), plus `offset` characters. */
function inLine(doc: PmNode, index: number, offset = 0): number {
	let pos = 0;
	for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
	return pos + 1 + offset;
}

/** Steps that type `text` at `pos` one character at a time, as a writer does. */
function typing(doc: PmNode, pos: number, text: string): { doc: PmNode; steps: Step[] } {
	const tr = new Transform(doc);
	for (const [i, char] of [...text].entries()) tr.insert(pos + i, schema.text(char));
	return { doc: tr.doc, steps: tr.steps };
}

/** Applies steps to a script. */
function apply(doc: PmNode, steps: readonly Step[]): PmNode {
	const tr = new Transform(doc);
	for (const step of steps) tr.step(step);
	return tr.doc;
}

/** The merged script, as prosemirror-collab makes it in the writer's editor. */
function collabMerge(base: PmNode, own: readonly Step[], remote: readonly Step[]): PmNode {
	let state = EditorState.create({ doc: base, plugins: [collab({ version: 0, clientID: 'me' })] });
	const tr = state.tr;
	for (const step of own) tr.step(step);
	state = state.apply(tr);
	expect(sendableSteps(state)?.steps).toHaveLength(own.length);
	state = state.apply(
		receiveTransaction(
			state,
			remote,
			remote.map(() => 'them')
		)
	);
	return state.doc;
}

describe('the changes between two copies', () => {
	const cases: [string, PmNode, PmNode][] = [
		['nothing', script('One', 'Two'), script('One', 'Two')],
		['text typed in a line', script('One', 'Two'), script('One', 'Two and more')],
		['text deleted', script('One', 'Two words'), script('One', 'Two')],
		['text changed in the middle', script('abcdef'), script('abXYef')],
		['repeated text', script('aaaa'), script('aaaaaa')],
		['repeated text shortened', script('abab'), script('ab')],
		[
			'bold text',
			script('One'),
			schema.nodeFromJSON({
				type: 'doc',
				content: [
					{
						type: 'element',
						attrs: { type: 'action' },
						content: [{ type: 'text', text: 'One', marks: [{ type: 'bold' }] }]
					}
				]
			})
		],
		['an element changed', script('Two'), script(['dialogue', 'Two'])],
		['an element and its text changed', script('two'), script(['character', 'TWO', 'V.O.'])],
		['a line added', script('One', 'Three'), script('One', 'Two', 'Three')],
		['a line removed', script('One', 'Two', 'Three'), script('One', 'Three')],
		['lines added at the start and end', script('Two'), script('One', 'Two', 'Three')],
		['every line replaced', script('One', 'Two'), script('Three', 'Four', 'Five')],
		['a page break added', script('One', 'Two'), script('One', 'pageBreak', 'Two')],
		['a page break for a line', script('One', 'Two', 'Three'), script('One', 'pageBreak', 'Three')],
		['lines moved', script('A', 'B', 'C', 'D'), script('C', 'A', 'B', 'D')],
		[
			'changes all through',
			script('INT. HOUSE - DAY', 'One', ['character', 'BOB'], ['dialogue', 'Hi.'], 'Two', 'Three'),
			script('INT. HOUSE - NIGHT', 'One more', 'New', ['character', 'BOB', 'O.S.'], 'Three', 'End')
		]
	];
	it.each(cases)('turn one into the other: %s', (_name, from, to) => {
		const steps = diffSteps(from, to);
		expect(apply(from, steps).eq(to)).toBe(true);
		if (from.eq(to)) expect(steps).toEqual([]);
	});

	it('changes only what differs in a line both have', () => {
		const steps = diffSteps(script('One', 'Two'), script('One', 'Two and more'));
		expect(steps).toHaveLength(1);
		expect((steps[0] as ReplaceStep).from).toBe(inLine(script('One', 'Two'), 1, 3));
	});

	it('replaces the lines between as a whole past the comparison limit', () => {
		const lines = Math.ceil(Math.sqrt(MATCH_LIMIT)) + 2;
		const from = script(...Array.from({ length: lines }, (_, i) => `a${i}`));
		const to = script(...Array.from({ length: lines }, (_, i) => (i % 2 ? `b${i}` : `a${i}`)), 'x');
		const steps = diffSteps(from, to);
		expect(steps).toHaveLength(1);
		expect(apply(from, steps).eq(to)).toBe(true);
	});

	it('keeps what the writer typed, merged with the changes between', () => {
		const base = script('One', 'Two', 'Three');
		const server = script('Zero', 'One', 'Two', 'Three!');
		const own = typing(base, inLine(base, 1, 3), ' more');
		const remote = diffSteps(base, server);
		expect(
			collabMerge(base, own.steps, remote).eq(script('Zero', 'One', 'Two more', 'Three!'))
		).toBe(true);
		expect(lostInMerge(base, own.steps, remote)).toEqual([]);
	});
});

describe('lost text as a save carries it', () => {
	it('is as it was while it fits', () => {
		expect(capLost(['a', 'b'])).toEqual(['a', 'b']);
		expect(capLost([])).toEqual([]);
	});

	it('puts pieces past the most a save may carry into the last, a new line between each', () => {
		const pieces = Array.from({ length: MAX_STEPS + 2 }, (_, i) => `${i}`);
		const capped = capLost(pieces);
		expect(capped).toHaveLength(MAX_STEPS);
		expect(capped.at(-1)).toBe(`${MAX_STEPS - 1}\n${MAX_STEPS}\n${MAX_STEPS + 1}`);
	});

	it('is cut to the most text a save may carry', () => {
		const half = 'x'.repeat(MAX_SCRIPT_SIZE / 2 + 1);
		const capped = capLost([half, half, 'more']);
		expect(capped.join('')).toHaveLength(MAX_SCRIPT_SIZE);
		expect(capped).toHaveLength(2);
	});
});

describe('what a merge loses', () => {
	it('is nothing when the changes are in different lines', () => {
		const base = script('One', 'Two');
		const own = typing(base, inLine(base, 0, 3), ' more');
		const remote = typing(base, inLine(base, 1, 3), ' too').steps;
		expect(lostInMerge(base, own.steps, remote)).toEqual([]);
		expect(collabMerge(base, own.steps, remote).eq(script('One more', 'Two too'))).toBe(true);
	});

	it('is nothing when nobody else changed anything', () => {
		const base = script('One');
		expect(lostInMerge(base, typing(base, inLine(base, 0, 3), '!').steps, [])).toEqual([]);
	});

	it('is the text typed into a line the other copy deleted', () => {
		const base = script('One', 'Two', 'Three');
		const own = typing(base, inLine(base, 1, 3), ' and more');
		const remote = [
			new ReplaceStep(
				inLine(base, 1) - 1,
				inLine(base, 2) - 1,
				schema.nodes.doc!.create().slice(0, 0)
			)
		];
		expect(lostInMerge(base, own.steps, remote)).toEqual([' and more']);
		expect(collabMerge(base, own.steps, remote).eq(script('One', 'Three'))).toBe(true);
	});

	it('keeps what survives, and lists only what doesn’t', () => {
		const base = script('One', 'Two', 'Three');
		const first = typing(base, inLine(base, 0, 3), ' kept');
		const second = typing(first.doc, inLine(first.doc, 1, 3), ' lost');
		const own = [...first.steps, ...second.steps];
		const remote = new Transform(base).delete(inLine(base, 1, 1), inLine(base, 1, 2)).steps;
		// Deleting the "w" of "Two" takes the line's middle, not where the writer typed (its end).
		expect(lostInMerge(base, own, remote)).toEqual([]);
		const removed = new Transform(base).delete(inLine(base, 1) - 1, inLine(base, 2) - 1).steps;
		expect(lostInMerge(base, own, removed)).toEqual([' lost']);
		expect(collabMerge(base, own, removed).eq(script('One kept', 'Three'))).toBe(true);
	});

	it('is one piece for text typed across lines, with a new line between', () => {
		const base = script('One', 'Two', 'Three');
		const tr = new Transform(base);
		tr.insert(inLine(base, 1, 3), schema.text(' end'));
		tr.split(inLine(tr.doc, 1, 7));
		tr.insert(inLine(tr.doc, 2), schema.text('New line'));
		const remote = new Transform(base).delete(inLine(base, 0, 1), inLine(base, 2, 2)).steps;
		expect(lostInMerge(base, tr.steps, remote)).toEqual([' end\nNew line']);
		expect(collabMerge(base, tr.steps, remote).textContent).toBe('Oree');
	});

	it('leaves out what the writer typed and then deleted', () => {
		const base = script('One', 'Two');
		const typed = typing(base, inLine(base, 1, 3), ' oops');
		const tr = new Transform(typed.doc).delete(inLine(typed.doc, 1, 4), inLine(typed.doc, 1, 8));
		const own = [...typed.steps, ...tr.steps];
		const remote = new Transform(base).delete(inLine(base, 1) - 1, inLine(base, 1, 4)).steps;
		// Only the space before "oops" is left of what was typed.
		expect(lostInMerge(base, own, remote)).toEqual([' ']);
	});

	it('is separate pieces for text typed apart', () => {
		const base = script('One', 'Two', 'Three');
		const first = typing(base, inLine(base, 1, 0), 'A');
		const second = typing(first.doc, inLine(first.doc, 1, 4), 'B');
		const own = [...first.steps, ...second.steps];
		const remote = new Transform(base).delete(inLine(base, 1) - 1, inLine(base, 2) - 1).steps;
		expect(lostInMerge(base, own, remote)).toEqual(['A', 'B']);
	});

	it('is nothing it can work out from changes that don’t fit the script', () => {
		const base = script('One');
		const misplaced = new ReplaceStep(0, 0, new Slice(Fragment.from(schema.text('x')), 0, 0));
		expect(misplaced.apply(base).failed).toBeTruthy();
		expect(lostInMerge(base, [misplaced], [])).toEqual([]);
	});

	it('is nothing it can work out from changes that don’t apply', () => {
		const base = script('One');
		const broken = new ReplaceStep(500, 501, schema.nodes.doc!.create().slice(0, 0));
		expect(lostInMerge(base, [broken], [])).toEqual([]);
	});

	it('matches what the editor’s merge keeps, over many changes on both sides', () => {
		const base = script(...Array.from({ length: 30 }, (_, i) => `Line ${i}`));
		let random = 7;
		const next = (n: number) => (random = (random * 1103515245 + 12345) % 2 ** 31) % n;
		/** Many small edits: typing marked words, deleting and removing lines, at random. */
		const edits = (doc: PmNode, count: number, who: string) => {
			const tr = new Transform(doc);
			for (let k = 0; k < count; k++) {
				const line = next(tr.doc.childCount);
				const start = inLine(tr.doc, line);
				const size = tr.doc.child(line).content.size;
				const kind = next(3);
				if (kind === 0) tr.insert(start + next(size + 1), schema.text(`[${who}${k}]`));
				else if (kind === 1 && size > 1) tr.delete(start, start + 1 + next(size - 1));
				else if (tr.doc.childCount > 2)
					tr.delete(start - 1, start - 1 + tr.doc.child(line).nodeSize);
			}
			return tr;
		};
		let losses = 0;
		for (let run = 0; run < 20; run++) {
			const own = edits(base, 40, 'o');
			const remote = edits(base, 40, 'r');
			const lost = lostInMerge(base, own.steps, remote.steps);
			const result = collabMerge(base, own.steps, remote.steps).textContent;
			// Everything the writer typed is in the result or listed as lost.
			for (const word of own.doc.textContent.match(/\[o\d+\]/g) ?? [])
				expect(result.includes(word) || lost.some((piece) => piece.includes(word))).toBe(true);
			// And nothing listed is in the result.
			for (const word of lost.join('').match(/\[o\d+\]/g) ?? []) {
				expect(result).not.toContain(word);
				losses++;
			}
		}
		// The runs did lose some, so the test checks something.
		expect(losses).toBeGreaterThan(5);
	});
});
