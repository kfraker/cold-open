import { EditorState, NodeSelection, TextSelection, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { scriptType } from '../script-types.ts';
import { scriptSchema } from './script-doc.ts';
import { isNewLine, lineOf } from './lines.ts';

// Which changes put the cursor on a new line, for screen readers to hear its type (story 2.10).

const feature = scriptType('feature')!;
const schema = scriptSchema(feature);
const line = (type: string, text = '') =>
	schema.node('element', { type, extension: null }, text ? schema.text(text) : undefined);
// INT. BAR (0–10, text from 1), page break (10–11), ANN (11–16, text from 12), Hello. (16–24,
// text from 17).
const doc = schema.node('doc', null, [
	line('sceneHeading', 'INT. BAR'),
	schema.node('pageBreak'),
	line('character', 'ANN'),
	line('dialogue', 'Hello.')
]);
/** The script with the cursor at `pos`. */
const at = (pos: number) => EditorState.create({ doc, selection: TextSelection.create(doc, pos) });

/** Whether `change` puts the cursor on a new line. */
function moves(state: EditorState, change: (tr: Transaction) => unknown, more?: typeof change) {
	const changes = [state.tr];
	change(changes[0]!);
	let next = state.apply(changes[0]!);
	if (more) {
		changes.push(next.tr);
		more(changes[1]!);
		next = next.apply(changes[1]!);
	}
	return isNewLine(lineOf(state), changes, lineOf(next));
}

describe('the line the cursor is on', () => {
	it('starts where its element does, and has its element', () => {
		expect(lineOf(at(5))).toEqual({ start: 0, element: 'sceneHeading' });
		expect(lineOf(at(19))).toEqual({ start: 16, element: 'dialogue' });
	});

	it('is where the cursor is, on a selected page break', () => {
		const state = EditorState.create({ doc, selection: NodeSelection.create(doc, 10) });
		expect(lineOf(state)).toEqual({ start: 11, element: 'pageBreak' });
	});
});

describe('a new line', () => {
	it('is not typing, or moving along the line', () => {
		expect(moves(at(14), (tr) => tr.insertText('IE'))).toBe(false);
		expect(moves(at(14), (tr) => tr.setSelection(TextSelection.create(tr.doc, 12)))).toBe(false);
	});

	it('is moving to another line', () => {
		expect(moves(at(14), (tr) => tr.setSelection(TextSelection.create(tr.doc, 17)))).toBe(true);
	});

	it('is a new line made with Enter, or a line joined to the one before with Backspace', () => {
		expect(moves(at(14), (tr) => tr.split(14).setSelection(TextSelection.create(tr.doc, 16)))).toBe(
			true
		);
		expect(moves(at(17), (tr) => tr.join(16))).toBe(true);
	});

	it('is the line’s element changing', () => {
		expect(moves(at(14), (tr) => tr.setNodeAttribute(11, 'type', 'transition'))).toBe(true);
	});

	it('is not the lines moving under the cursor, as when a co-writer adds lines above', () => {
		expect(moves(at(19), (tr) => tr.insert(0, line('action', 'Rain.')))).toBe(false);
		// Followed through every change, as when a plugin adds one to the co-writer's.
		expect(
			moves(
				at(19),
				(tr) => tr.insert(0, line('action', 'Rain.')),
				(tr) => tr.insert(0, line('action', 'Wind.'))
			)
		).toBe(false);
	});
});
