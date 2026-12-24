// Screen readers hear the element type on every new line (story 2.10): when the cursor moves to
// another line, by arrows, Enter, Backspace or a click, and when its line's element changes. Not
// when the lines move under it, as when a co-writer adds a line above: the line's start is
// followed through each change, so it's still the same line.
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { currentElement } from './script-schema.ts';

/** The line the cursor is on: where it starts, and its element. */
export type Line = { start: number; element: string };

/** The line the cursor is on. On a selected page break, or between lines, it's where the cursor is. */
export function lineOf(state: EditorState): Line {
	const { $head } = state.selection;
	return { start: $head.depth ? $head.before(1) : $head.pos, element: currentElement(state) };
}

/** Whether, after these changes, the cursor is on another line, or its line's element changed. */
export function isNewLine(before: Line, changes: readonly Transaction[], after: Line): boolean {
	const start = changes.reduce((pos, tr) => tr.mapping.map(pos), before.start);
	return start !== after.start || before.element !== after.element;
}
