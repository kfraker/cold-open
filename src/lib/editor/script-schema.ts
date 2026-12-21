// The editor's document (story 2.2): a script is a list of elements, one per paragraph, each with
// the id of its element in the script type (`sceneHeading`, `dialogue`, ...), plus forced page
// breaks. Text can be bold, italic or underlined (2.11), and nothing else. The same document shape
// serves every script type, so a type's elements are data (the `type` attribute), not one node
// each, and changing an element is one attribute change that merges cleanly (spike 2.S).
//
// Pasting (threat T3): the schema is the allow-list. Only these nodes and marks can be read from
// pasted HTML; any other tag, attribute, style, link, image or script is dropped. Text pasted from
// another app becomes action, or dialogue when pasted or dropped into dialogue (`pastedElement`).
// Text copied within the editor keeps its elements, checked against the script type.
import { Extension, Mark, Node, type Extensions } from '@tiptap/core';
import {
	DOMSerializer,
	Fragment,
	Slice,
	type DOMOutputSpec,
	type Node as PmNode,
	type ResolvedPos,
	type Schema
} from '@tiptap/pm/model';
import {
	NodeSelection,
	Plugin,
	PluginKey,
	Selection,
	type Command,
	type EditorState,
	type Transaction
} from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { ScriptType, TextElement } from '../script-type-schema.ts';
import { elementDigit, elementShortcuts, isApple } from './shortcuts.ts';

/** The ids of a script type's text elements, the ones that hold text. */
export function textElementIds(type: ScriptType): string[] {
	return type.elements.filter((element) => element.kind === 'text').map((element) => element.id);
}

/**
 * The element that text pasted from another app becomes: dialogue when the cursor is in dialogue,
 * otherwise action. A type without action uses its starting element.
 */
export function pastedElement(type: ScriptType, current: string): string {
	const ids = textElementIds(type);
	if (current === 'dialogue' && ids.includes('dialogue')) return 'dialogue';
	return ids.includes('action') ? 'action' : type.start;
}

/** An empty script: one element, the type's starting element. */
export function emptyScript(type: ScriptType) {
	return { type: 'doc', content: [{ type: 'element', attrs: { type: type.start } }] };
}

/**
 * The id of the element the cursor is in, or of the page break that's selected. With the whole
 * script selected, the cursor is after its last element, which is the one named.
 */
export function currentElement(state: EditorState): string {
	const { selection } = state;
	if (selection instanceof NodeSelection) return selection.node.type.name;
	return elementAt(selection.$head);
}

/**
 * The id of the element at a position. Between elements, it's the one before, or the first at the
 * very start of the script.
 */
function elementAt($pos: ResolvedPos): string {
	const node = $pos.parent.isTextblock
		? $pos.parent
		: $pos.doc.child(Math.max($pos.index() - 1, 0));
	return node.attrs.type ?? node.type.name;
}

/**
 * Changes every line the selection touches to element `id` (story 2.4), from the picker or Ctrl +
 * 1–8. A selected page break stays as it is.
 */
export const setElement =
	(id: string): Command =>
	(state, dispatch) => {
		const { from, to } = state.selection;
		const tr = state.tr;
		// The script's own lines only: an element has nothing inside it to change. A selection that
		// ends at the very start of a line (Shift + Down from the start of the line above) has none
		// of it selected, so leaves it.
		state.doc.nodesBetween(from, to, (node, pos) => {
			const untouched = from < to && to === pos + 1;
			if (node.isTextblock && !untouched && node.attrs.type !== id) {
				tr.setNodeAttribute(pos, 'type', id);
			}
			return false;
		});
		if (tr.docChanged) dispatch?.(tr.scrollIntoView());
		return true;
	};

/** An element id from pasted or saved HTML, or the type's starting element if it isn't one. */
function knownElement(type: ScriptType, id: string | null): string {
	return id !== null && textElementIds(type).includes(id) ? id : type.start;
}

// Bold, italic and underline, read from the tags and styles other apps use. Google Docs wraps
// everything it copies in <b style="font-weight:normal">, which isn't bold.
const Bold = Mark.create({
	name: 'bold',
	parseHTML: () => [
		{ tag: 'strong' },
		{ tag: 'b', getAttrs: (node) => node.style.fontWeight !== 'normal' && null },
		{ style: 'font-weight', getAttrs: (value) => /^(bold(er)?|[5-9]\d{2})$/.test(value) && null }
	],
	renderHTML: () => ['strong', 0]
});
const Italic = Mark.create({
	name: 'italic',
	parseHTML: () => [
		{ tag: 'em' },
		{ tag: 'i', getAttrs: (node) => node.style.fontStyle !== 'normal' && null },
		{ style: 'font-style', getAttrs: (value) => value === 'italic' && null }
	],
	renderHTML: () => ['em', 0]
});
const Underline = Mark.create({
	name: 'underline',
	parseHTML: () => [
		{ tag: 'u' },
		{ style: 'text-decoration', getAttrs: (value) => value.includes('underline') && null },
		{ style: 'text-decoration-line', getAttrs: (value) => value.includes('underline') && null }
	],
	renderHTML: () => ['u', 0]
});

const Doc = Node.create({ name: 'doc', topNode: true, content: 'block+' });
const Text = Node.create({ name: 'text', group: 'inline' });

/** The editor's extensions for a script type: its document, marks and paste rules. */
export function scriptExtensions(type: ScriptType): Extensions {
	const Element = Node.create({
		name: 'element',
		group: 'block',
		content: 'text*',
		marks: 'bold italic underline',
		addAttributes: () => ({
			type: {
				default: type.start,
				parseHTML: (node) => knownElement(type, node.getAttribute('data-type')),
				renderHTML: (attributes) => ({ 'data-type': attributes.type, class: 'element' })
			}
		}),
		parseHTML: () => [{ tag: 'p' }],
		renderHTML: ({ HTMLAttributes }) => ['p', HTMLAttributes, 0]
	});

	const PageBreak = Node.create({
		name: 'pageBreak',
		group: 'block',
		atom: true,
		selectable: true,
		parseHTML: () => [{ tag: 'hr[data-type="pageBreak"]' }],
		renderHTML: () => ['hr', { 'data-type': 'pageBreak', class: 'page-break' }]
	});

	const Paste = Extension.create({
		name: 'paste',
		addProseMirrorPlugins() {
			return [pastePlugin(type, this.editor.schema)];
		}
	});

	return [Doc, Text, Element, PageBreak, Bold, Italic, Underline, Paste, keysExtension(type)];
}

// Enter and Tab (story 2.3), from each element's `keys` in the script type, and Ctrl (⌘ on Apple
// devices) + 1–8 to change the element (story 2.4). Tab changes elements inside the script, so it
// would trap keyboard users there (WCAG 2.1.2): Escape lets the next Tab or Shift+Tab leave, as
// code editors do, and the editor's description says so.
/** Keys that leave Escape's way out of the script open: Tab itself, and modifiers on their own. */
const KEEP_LEAVING = new Set([
	'Escape',
	'Tab',
	'Shift',
	'Control',
	'Alt',
	'AltGraph',
	'Meta',
	'CapsLock'
]);

function keysExtension(type: ScriptType) {
	const rules = new Map(
		type.elements
			.filter((element): element is TextElement => element.kind === 'text')
			.map((element) => [element.id, element.keys])
	);
	// An element the type doesn't know follows the starting element's rules.
	const keysOf = (node: PmNode) => rules.get(node.attrs.type) ?? rules.get(type.start)!;
	// Escape was the last key pressed, so Tab and Shift+Tab leave the script.
	let leaving = false;
	const reset = () => {
		leaving = false;
		return false;
	};

	/** Sets the element of the line the cursor is in. */
	const retype =
		(id: string): Command =>
		(state, dispatch) => {
			dispatch?.(state.tr.setNodeAttribute(state.selection.$from.before(), 'type', id));
			return true;
		};
	/**
	 * Splits the line at the cursor, once any selection is deleted (`tr`); with `id`, the new line
	 * is that element.
	 */
	const split = (
		state: EditorState,
		tr: Transaction,
		dispatch: Parameters<Command>[1],
		id?: string
	) => {
		const { $from } = tr.selection;
		// Bold, italic or underline carry on into the new line, as ProseMirror's own split does.
		const marks = state.storedMarks ?? ($from.parentOffset ? $from.marks() : null);
		tr.split($from.pos, 1, id ? [{ type: $from.parent.type, attrs: { type: id } }] : undefined);
		if (marks) tr.ensureMarks(marks);
		dispatch?.(tr.scrollIntoView());
		return true;
	};
	/** The cursor's line, if the cursor is in one and nothing is selected. */
	const line = (state: EditorState) => {
		const { selection } = state;
		return selection.empty && selection.$from.parent.isTextblock ? selection.$from : null;
	};

	const enter: Command = (state, dispatch) => {
		if (state.selection instanceof NodeSelection) return false; // a page break: as usual
		// Selected text goes first, even the whole script, which leaves one empty start element.
		const tr = state.tr.deleteSelection();
		const { $from } = tr.selection;
		const { enter, emptyEnter } = keysOf($from.parent);
		const isEmpty = state.selection.empty && $from.parent.content.size === 0;
		if (isEmpty && emptyEnter) return retype(emptyEnter)(state, dispatch);
		const atEnd = $from.parentOffset === $from.parent.content.size;
		return split(state, tr, dispatch, atEnd ? enter : undefined);
	};
	const tab =
		(rule: 'tab' | 'shiftTab'): Command =>
		(state, dispatch) => {
			if (leaving) return false; // the browser moves focus out
			const $cursor = line(state);
			if (!$cursor) return true;
			const keys = keysOf($cursor.parent);
			const target = keys[rule];
			if ($cursor.parent.content.size === 0) return target ? retype(target)(state, dispatch) : true;
			const atEnd = $cursor.parentOffset === $cursor.parent.content.size;
			if (rule === 'tab' && atEnd && keys.tabAtEnd)
				return split(state, state.tr, dispatch, keys.tabAtEnd);
			return true;
		};
	const backspace: Command = (state, dispatch) => {
		const $cursor = line(state);
		if (!$cursor || $cursor.parent.content.size > 0) return false;
		// The last line there is to type in stays, even beside a page break, where ProseMirror's own
		// Backspace would remove it.
		let lines = 0;
		state.doc.forEach((node) => (lines += node.isTextblock ? 1 : 0));
		if (lines === 1) return true;
		// An empty line goes, and the cursor goes to the end of the line before, or the start of
		// the next if it was first.
		const from = $cursor.before();
		const tr = state.tr.delete(from, $cursor.after());
		const bias = from === 0 ? 1 : -1;
		dispatch?.(tr.setSelection(Selection.near(tr.doc.resolve(from), bias)).scrollIntoView());
		return true;
	};

	const shortcuts = elementShortcuts(type);

	return Extension.create({
		name: 'scriptKeys',
		addKeyboardShortcuts() {
			const run = (command: Command) => () => command(this.editor.state, this.editor.view.dispatch);
			return {
				Enter: run(enter),
				Tab: run(tab('tab')),
				'Shift-Tab': run(tab('shiftTab')),
				Backspace: run(backspace),
				Escape: () => {
					leaving = true;
					return false;
				}
			};
		},
		addProseMirrorPlugins: () => [
			new Plugin({
				key: new PluginKey('scriptLeaving'),
				props: {
					// Any other key puts Tab back to changing elements, and so does clicking in the
					// script or leaving it. A modifier on its own doesn't: screen reader users press
					// Ctrl to stop speech, for one. This runs before the keymaps, which would stop a
					// key they handle from reaching a later handler.
					handleDOMEvents: {
						keydown(_view, event) {
							if (!KEEP_LEAVING.has(event.key)) leaving = false;
							return false;
						},
						mousedown: reset,
						blur: reset
					},
					// Read from the key's place rather than as a keymap entry, so keyboards whose
					// digits need Shift work too. While typing in the script, these keys don't switch
					// the browser's tabs, as they would elsewhere.
					handleKeyDown(view, event) {
						const digit = elementDigit(event, isApple(navigator.platform));
						if (digit === undefined) return false;
						const shortcut = shortcuts[digit - 1];
						if (shortcut) setElement(shortcut.id)(view.state, view.dispatch);
						return true;
					}
				}
			})
		]
	});
}

/** The attribute this editor puts on the HTML it copies, to know its own elements when pasted. */
const COPIED = 'data-cold-open';

/**
 * Writes copied elements as HTML, as usual, and marks them as this editor's. Other editors built on
 * the same kit (ProseMirror) mark what they copy with data-pm-slice too, so that isn't enough.
 */
class ClipboardSerializer extends DOMSerializer {
	override serializeFragment(
		fragment: Fragment,
		options?: { document?: Document },
		target?: HTMLElement | DocumentFragment
	) {
		const dom = super.serializeFragment(fragment, options, target);
		// Only the copied elements themselves, not the text inside them.
		if (!target) for (const child of Array.from(dom.children)) child.setAttribute(COPIED, '');
		return dom;
	}
}

function pastePlugin(type: ScriptType, schema: Schema): Plugin {
	const { nodes, marks } = DOMSerializer.fromSchema(schema);
	const clipboardSerializer = new ClipboardSerializer(
		nodes as Record<string, (node: PmNode) => DOMOutputSpec>,
		marks
	);
	// Whether the HTML being pasted was copied from this editor, and where text is being dropped.
	let fromEditor = false;
	let dropAt: number | undefined;
	return new Plugin({
		key: new PluginKey('scriptPaste'),
		props: {
			clipboardSerializer,
			handleDOMEvents: {
				paste() {
					fromEditor = false;
					dropAt = undefined;
					return false;
				},
				drop(view, event) {
					fromEditor = false;
					dropAt = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
					return false;
				}
			},
			transformPastedHTML(html) {
				fromEditor = html.includes(COPIED);
				return html;
			},
			transformPasted(slice, view) {
				// Dragging within the editor moves its own elements.
				const internal = fromEditor || view.dragging !== null;
				const at = dropAt === undefined ? null : view.state.doc.resolve(dropAt);
				fromEditor = false;
				dropAt = undefined;
				if (internal) return slice;
				return asElement(
					slice,
					view,
					pastedElement(type, at ? elementAt(at) : currentElement(view.state))
				);
			}
		}
	});
}

/**
 * Every pasted element becomes `id`, and page breaks are left out. Pasted text alone, not in an
 * element, joins the element the cursor is in, as it is.
 */
function asElement(slice: Slice, view: EditorView, id: string): Slice {
	const element = view.state.schema.nodes.element!;
	const pageBreak = view.state.schema.nodes.pageBreak!;
	const nodes: PmNode[] = [];
	// A page break is a leaf, so it's never an open end of the slice, and leaving it out keeps the
	// slice's open ends where they were.
	slice.content.forEach((node) => {
		if (node.type === element) nodes.push(element.create({ type: id }, node.content));
		else if (node.type !== pageBreak) nodes.push(node);
	});
	if (nodes.length === 0) return Slice.empty;
	return new Slice(Fragment.from(nodes), slice.openStart, slice.openEnd);
}
