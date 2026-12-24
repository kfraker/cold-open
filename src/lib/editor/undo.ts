// Undo and redo (story 2.8), with ProseMirror's own history, which works with its collaboration
// (spike 2.S): changes from elsewhere arrive marked as not the writer's own (prosemirror-collab's
// receiveTransaction), so undo never takes them back, and the history is moved to fit around them.
// Undoing a change can also take out words typed inside it since (decision log, 2026-12-18):
// words typed between letters the writer typed stay, but words typed inside one change, such as
// a paste, go with it (undo.svelte.spec.ts).
//
// One undo takes back a burst of typing: everything typed without a half-second pause. Anything
// else is undone on its own (owner's choice, 2026-12-23): a new line or one removed, an element
// change, a chosen suggestion, a paste or drop. The keys are Ctrl or ⌘ + Z to undo, and Ctrl or
// ⌘ + Shift + Z, or Ctrl or ⌘ + Y, to redo. The top bar's buttons run `undo` and `redo` too.
import { Extension } from '@tiptap/core';
import { closeHistory, history, isHistoryTransaction, redo, undo } from '@tiptap/pm/history';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import type { ReplaceStep } from '@tiptap/pm/transform';

export { redo, undo };

/** How long a pause in typing starts a new undo step, in milliseconds. */
export const UNDO_PAUSE = 500;

/** Meta for a change that is undone on its own, such as a chosen suggestion. */
export const ON_ITS_OWN = 'undoOnItsOwn';

const UI_ON_ITS_OWN = new Set(['paste', 'drop', 'cut']);

/**
 * Whether a change is typing: text put in or taken out within one line, and nothing else. A new
 * line, a line removed or joined, or an element change (an attribute step) isn't.
 */
export function isTyping(tr: Transaction): boolean {
	if (tr.getMeta(ON_ITS_OWN) || UI_ON_ITS_OWN.has(tr.getMeta('uiEvent'))) return false;
	return tr.steps.every((step, i) => {
		// Told by its JSON type, not `instanceof`: the browser tests can load two copies of the
		// class (see autocomplete.ts).
		if (step.toJSON().stepType !== 'replace') return false;
		const { slice, from, to } = step as ReplaceStep;
		if (slice.openStart !== 0 || slice.openEnd !== 0) return false;
		let text = true;
		slice.content.forEach((node) => (text &&= node.isText));
		if (!text) return false;
		const doc = tr.docs[i]!;
		return doc.resolve(from).sameParent(doc.resolve(to));
	});
}

/** Whether there's anything to undo, or to redo. */
export type UndoState = { undo: boolean; redo: boolean };

export const undoState = (state: EditorState): UndoState => ({
	undo: undo(state),
	redo: redo(state)
});

/** The history, its keys, and the rule that keeps anything but typing to its own step. */
export const UndoRedo = Extension.create<object, { closeNext: boolean }>({
	name: 'undoRedo',
	addStorage: () => ({ closeNext: false }),
	addProseMirrorPlugins: () => [history({ newGroupDelay: UNDO_PAUSE })],
	addKeyboardShortcuts() {
		const run = (command: typeof undo) => () =>
			command(this.editor.state, this.editor.view.dispatch);
		return {
			'Mod-z': run(undo),
			'Mod-Shift-z': run(redo),
			'Mod-y': run(redo)
		};
	},
	dispatchTransaction({ transaction: tr, next }) {
		const mine = tr.docChanged && tr.getMeta('addToHistory') !== false;
		if (mine && !isHistoryTransaction(tr)) {
			const own = !isTyping(tr);
			// A step of its own starts afresh, and so does whatever comes after it.
			if (own || this.storage.closeNext) closeHistory(tr);
			this.storage.closeNext = own;
		}
		next(tr);
	}
});
