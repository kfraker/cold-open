// Auto-complete in the editor (story 2.5): the list of suggestions (`suggest.ts`) for the line
// being typed, and its keys. The list opens as letters are typed at the end of a character name or
// scene heading (owner's choice, 2026-12-20), and closes when the cursor moves, the script loses
// focus, or Escape is pressed. While it's open, Up and Down move through it, Enter or Tab chooses,
// and Escape closes it. The script's textbox points to the list and its active suggestion
// (aria-controls, aria-activedescendant), so screen readers announce them; the page draws it.
import { Extension } from '@tiptap/core';
import { isHistoryTransaction } from '@tiptap/pm/history';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { ScriptType } from '../script-type-schema.ts';
import { suggestRule, suggestionsFor, type Line, type Suggestions } from './suggest.ts';
import { ON_ITS_OWN } from './undo.ts';

type AutocompleteState = {
	/** Whether the list may show: text was just typed or chosen, and nothing has closed it since. */
	live: boolean;
	/** The suggestion moved to with Up or Down; null for the one chosen first. */
	active: number | null;
	/** A name was just chosen, so its extensions are offered. */
	picked: boolean;
};
type Action = { close: true } | { active: number } | { chose: 'name' | 'other' };

const key = new PluginKey<AutocompleteState>('autocomplete');

/** The open list: its suggestions, where its text is in the script, and the active one (-1: none). */
export type OpenList = Suggestions & {
	/** Where the line's text starts in the script. */
	start: number;
	/** The end of the line's text, where the cursor is. */
	end: number;
	active: number;
};

// Worked out once per editor state, since the keys, the textbox's attributes and the page all ask.
const lists = new WeakMap<EditorState, OpenList | null>();

/** The list of suggestions open in this editor state, if there is one. */
export function openList(state: EditorState, type: ScriptType): OpenList | null {
	if (lists.has(state)) return lists.get(state)!;
	const list = findList(state, type);
	lists.set(state, list);
	return list;
}

function findList(state: EditorState, type: ScriptType): OpenList | null {
	const plugin = key.getState(state)!;
	const { selection } = state;
	const $head = selection.$head;
	const { parent } = $head;
	if (!plugin.live || !selection.empty || !parent.isTextblock) return null;
	if ($head.parentOffset !== parent.content.size || !suggestRule(type, parent.attrs.type))
		return null;
	const lines: Line[] = [];
	let at = 0;
	state.doc.forEach((node, _offset, index) => {
		if (!node.isTextblock) return;
		if (index === $head.index(0)) at = lines.length;
		lines.push({ type: node.attrs.type, text: node.textContent });
	});
	const suggestions = suggestionsFor(type, lines, at, parent.attrs.extension, plugin.picked);
	if (!suggestions) return null;
	const first = suggestions.preselect ? 0 : -1;
	return { ...suggestions, start: $head.start(), end: $head.pos, active: plugin.active ?? first };
}

/** Puts suggestion `index` of the open list in the script. */
export function choose(view: EditorView, list: OpenList, index: number) {
	const option = list.options[index]!;
	const tr = view.state.tr.insertText(option.text, list.start + list.from, list.end);
	if (option.extension) tr.setNodeAttribute(list.start - 1, 'extension', option.extension);
	tr.setMeta(key, { chose: list.kind === 'names' ? 'name' : 'other' } satisfies Action);
	// Undone on its own, back to what was typed (story 2.8).
	view.dispatch(tr.setMeta(ON_ITS_OWN, true).scrollIntoView());
}

/**
 * Whether a change is typing (or deleting) in the text, which opens the list. A change of element
 * (only attributes) or a paste or drop doesn't, so it never readies a suggestion for Enter. Nor
 * does an undo or redo (story 2.8).
 */
const typing = (tr: Transaction) =>
	// An attribute step is told by its `attr`, not `instanceof AttrStep`: the browser tests' first
	// run after a new import has two copies of the class, and the check failed there.
	!tr.getMeta('uiEvent') && !isHistoryTransaction(tr) && tr.steps.some((step) => !('attr' in step));

const act = (view: EditorView, action: Action) => view.dispatch(view.state.tr.setMeta(key, action));

/** The id of suggestion `index` in the list with id `listId`. */
export const optionId = (listId: string, index: number) => `${listId}-${index}`;

/** Auto-complete for a script type, its list drawn with the id `listId`. */
export function autocomplete(type: ScriptType, listId: string) {
	return Extension.create({
		name: 'autocomplete',
		// Before Enter, Tab and Escape do anything else in the script.
		priority: 1000,
		addProseMirrorPlugins: () => [
			new Plugin<AutocompleteState>({
				key,
				state: {
					init: () => ({ live: false, active: null, picked: false }),
					apply(tr, previous) {
						const action = tr.getMeta(key) as Action | undefined;
						if (action && 'chose' in action)
							return { live: true, active: null, picked: action.chose === 'name' };
						if (action && 'active' in action) return { ...previous, active: action.active };
						if (action || (tr.selectionSet && !tr.docChanged) || (tr.docChanged && !typing(tr)))
							return { live: false, active: null, picked: false };
						if (tr.docChanged) return { live: true, active: null, picked: false };
						return previous;
					}
				},
				props: {
					attributes(state) {
						const list = openList(state, type);
						if (!list) return {};
						const attributes: Record<string, string> = { 'aria-controls': listId };
						if (list.active >= 0)
							attributes['aria-activedescendant'] = optionId(listId, list.active);
						return attributes;
					},
					handleDOMEvents: {
						blur(view) {
							if (openList(view.state, type)) act(view, { close: true });
							return false;
						}
					},
					handleKeyDown(view, event) {
						const list = openList(view.state, type);
						// ProseMirror leaves keys alone while a word is being composed, as with an input method.
						if (!list || event.ctrlKey || event.metaKey || event.altKey) return false;
						const count = list.options.length;
						switch (event.key) {
							case 'ArrowDown':
								act(view, { active: (list.active + 1) % count });
								return true;
							case 'ArrowUp':
								act(view, { active: list.active <= 0 ? count - 1 : list.active - 1 });
								return true;
							case 'Escape':
								act(view, { close: true });
								return true;
							case 'Enter':
							case 'Tab':
								// With none active, or Shift held, the key does as usual.
								if (list.active < 0 || event.shiftKey) return false;
								choose(view, list, list.active);
								return true;
							default:
								return false;
						}
					}
				}
			})
		]
	});
}
