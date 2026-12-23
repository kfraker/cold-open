import type { Node as PmNode } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { describe, expect, it } from 'vitest';
import { scriptType } from '../script-types.ts';
import { authorAt, isAuthors, mapAuthorsThrough, type Span } from './authors.ts';
import { emptyDoc, scriptSchema } from './script-doc.ts';

// Who wrote what (story 2.6): kept through every kind of change, so compare (7.3) can show it.

const feature = scriptType('feature')!;
const schema = scriptSchema(feature);
/** Types `text` at `pos`, as the editor would. */
const type = (tr: Transform, text: string, pos: number) => tr.insert(pos, schema.text(text));

/** Every character of the script's text, with its position. */
function characters(doc: PmNode): { pos: number; char: string }[] {
	const result: { pos: number; char: string }[] = [];
	doc.descendants((node, pos) => {
		if (node.isText) [...node.text!].forEach((char, i) => result.push({ pos: pos + i, char }));
	});
	return result;
}

/** A writer's change to the script, and who wrote what after it. */
function change(state: { doc: PmNode; spans: Span[] }, by: string, edit: (tr: Transform) => void) {
	const tr = new Transform(state.doc);
	edit(tr);
	return { doc: tr.doc, spans: mapAuthorsThrough(state.spans, tr.mapping.maps, by) };
}

/** A pseudo-random number generator, so a failing run can be repeated from its seed. */
function random(seed: number) {
	return () => {
		seed = (seed * 1103515245 + 12345) % 2 ** 31;
		return seed / 2 ** 31;
	};
}

describe('who wrote what', () => {
	it('credits typed text to its writer', () => {
		let state = { doc: emptyDoc(feature), spans: [] as Span[] };
		state = change(state, 'ann', (tr) => type(tr, 'INT. BAR', 1));
		state = change(state, 'ben', (tr) => type(tr, ' - NIGHT', 9));
		expect(state.spans).toEqual([
			{ from: 1, to: 9, by: 'ann' },
			{ from: 9, to: 17, by: 'ben' }
		]);
		expect(authorAt(state.spans, 8)).toBe('ann');
		expect(authorAt(state.spans, 9)).toBe('ben');
		expect(authorAt(state.spans, 17)).toBeUndefined();
	});

	it('splits a stretch when text is typed inside it, and joins a writer’s neighbours', () => {
		let state = { doc: emptyDoc(feature), spans: [] as Span[] };
		state = change(state, 'ann', (tr) => type(tr, 'abcd', 1));
		state = change(state, 'ben', (tr) => type(tr, 'XY', 3));
		expect(state.spans).toEqual([
			{ from: 1, to: 3, by: 'ann' },
			{ from: 3, to: 5, by: 'ben' },
			{ from: 5, to: 7, by: 'ann' }
		]);
		state = change(state, 'ann', (tr) => tr.delete(3, 5));
		expect(state.spans).toEqual([{ from: 1, to: 5, by: 'ann' }]);
	});

	it('leaves it as it was when an element changes type', () => {
		let state = { doc: emptyDoc(feature), spans: [] as Span[] };
		state = change(state, 'ann', (tr) => type(tr, 'BOB', 1));
		state = change(state, 'ben', (tr) => tr.setNodeAttribute(0, 'type', 'character'));
		expect(state.spans).toEqual([{ from: 1, to: 4, by: 'ann' }]);
	});

	// Two writers type, delete, split and join lines at random. Ann only types "a" and Ben only
	// types "b", so each character shows who should be credited with it.
	it.each([1, 2, 3, 4, 5])(
		'credits every character correctly after random edits (seed %i)',
		(seed) => {
			const next = random(seed);
			const pick = (n: number) => Math.floor(next() * n);
			let state = { doc: emptyDoc(feature), spans: [] as Span[] };
			for (let i = 0; i < 400; i++) {
				const writer = next() < 0.5 ? 'a' : 'b';
				const chars = characters(state.doc);
				const textPositions = [...new Set(chars.flatMap(({ pos }) => [pos, pos + 1]))];
				const anywhere = () =>
					textPositions.length ? textPositions[pick(textPositions.length)]! : 1;
				const kind = pick(10);
				state = change(state, writer, (tr) => {
					if (kind < 6 || !chars.length) type(tr, writer.repeat(1 + pick(3)), anywhere());
					else if (kind < 8) {
						const [from, to] = [anywhere(), anywhere()].sort((x, y) => x - y);
						tr.delete(from!, to!);
					} else if (kind < 9) tr.split(anywhere());
					else {
						// Joins a line to the one before, if there's one.
						const index = pick(tr.doc.childCount);
						if (index > 0) {
							let pos = 0;
							for (let c = 0; c < index; c++) pos += tr.doc.child(c).nodeSize;
							tr.join(pos);
						}
					}
				});
				for (const { pos, char } of characters(state.doc))
					expect(authorAt(state.spans, pos), `step ${i}, position ${pos}`).toBe(char);
			}
			// Both writers' text is still there to check.
			const left = new Set(characters(state.doc).map(({ char }) => char));
			expect(left).toEqual(new Set(['a', 'b']));
		}
	);

	it('reads back only a list of stretches', () => {
		expect(isAuthors([{ from: 1, to: 2, by: 'ann' }])).toBe(true);
		expect(isAuthors([])).toBe(true);
		expect(isAuthors({})).toBe(false);
		expect(isAuthors([null])).toBe(false);
		expect(isAuthors([{ from: 1, to: 2 }])).toBe(false);
		expect(isAuthors([{ from: 1.5, to: 2, by: 'ann' }])).toBe(false);
		expect(isAuthors([{ from: 1, to: '2', by: 'ann' }])).toBe(false);
	});
});
