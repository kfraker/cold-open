// Spike 2.S: seeded random edits, applied as a writer would make them (each is an
// ordinary local transaction, so it goes into that writer's undo history).

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';

export function rng(seed: number) {
	return () => {
		seed = (seed * 1664525 + 1013904223) >>> 0;
		return seed / 2 ** 32;
	};
}

const TYPES = ['scene', 'action', 'character', 'parenthetical', 'dialogue', 'transition'];
const MARKS = ['bold', 'italic', 'underline'];

export type EditOptions = {
	/** Element indexes to aim at with probability `focus` (e.g. a paragraph both writers edit). */
	hot?: [number, number];
	focus?: number;
	/** Which kinds of edit to make. */
	kinds?: string[];
	/** Prefix for inserted tokens, e.g. "A" -> "A17x". */
	tag: string;
	/** Insert anywhere, even inside a word (default: only between words). */
	anywhere?: boolean;
};

let counter = 0;

/** Pick an element and return [start position of its content, its node]. */
function pickElement(editor: Editor, r: () => number, o: EditOptions) {
	const doc = editor.state.doc;
	let index: number;
	if (o.hot && r() < (o.focus ?? 0)) index = o.hot[0] + Math.floor(r() * (o.hot[1] - o.hot[0] + 1));
	else index = Math.floor(r() * doc.childCount);
	index = Math.min(index, doc.childCount - 1);
	let pos = 0;
	for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
	return { index, start: pos + 1, node: doc.child(index) };
}

/** Choose what kind of edit to make next. */
export function pickKind(r: () => number, o: EditOptions) {
	return (o.kinds ?? DEFAULT_KINDS)[Math.floor(r() * (o.kinds ?? DEFAULT_KINDS).length)];
}

const DEFAULT_KINDS = [
	'insert',
	'insert',
	'insert',
	'insert',
	'delete',
	'split',
	'join',
	'type',
	'mark',
	'undo'
];

/** Make one edit of the given kind. Returns the token inserted, if any. */
export function applyEdit(
	editor: Editor,
	kind: string,
	r: () => number,
	o: EditOptions
): string | null {
	const { index, start, node } = pickElement(editor, r, o);
	const len = node.content.size;
	const at = start + Math.floor(r() * (len + 1));
	const tr = editor.state.tr;
	switch (kind) {
		case 'insert': {
			const token = `${o.tag}${++counter}x`;
			let at = start + Math.floor(r() * (len + 1));
			if (!o.anywhere) {
				// Only between words, so one token never lands inside another.
				const text = node.textContent;
				const gaps = [0, len];
				for (let i = 1; i < len; i++) if (text[i - 1] === ' ') gaps.push(i);
				at = start + gaps[Math.floor(r() * gaps.length)];
			}
			const words = ` ${token} `;
			editor.view.dispatch(
				tr.insertText(words, at).setSelection(TextSelection.create(tr.doc, at + words.length))
			);
			return token;
		}
		case 'delete': {
			if (len < 2) return null;
			const from = start + Math.floor(r() * (len - 1));
			const to = Math.min(start + len, from + 1 + Math.floor(r() * 12));
			editor.view.dispatch(tr.delete(from, to));
			return null;
		}
		case 'split': {
			editor.view.dispatch(
				tr.split(at, 1, [{ type: editor.schema.nodes.element, attrs: { type: 'action' } }])
			);
			return null;
		}
		case 'join': {
			if (index === 0) return null;
			editor.view.dispatch(tr.join(start - 1));
			return null;
		}
		case 'type': {
			const type = TYPES[Math.floor(r() * TYPES.length)];
			editor.view.dispatch(tr.setNodeMarkup(start - 1, undefined, { type }));
			return null;
		}
		case 'mark': {
			if (len < 2) return null;
			const from = start + Math.floor(r() * (len - 1));
			const to = Math.min(start + len, from + 1 + Math.floor(r() * 20));
			const mark = editor.schema.marks[MARKS[Math.floor(r() * MARKS.length)]];
			const has = editor.state.doc.rangeHasMark(from, to, mark);
			editor.view.dispatch(
				has ? tr.removeMark(from, to, mark) : tr.addMark(from, to, mark.create())
			);
			return null;
		}
		case 'deleteElement': {
			if (editor.state.doc.childCount < 2) return null;
			editor.view.dispatch(tr.delete(start - 1, start - 1 + node.nodeSize));
			return null;
		}
		case 'undo':
			return null; // handled by the caller, which knows the model
	}
	return null;
}

export function resetCounter() {
	counter = 0;
}
