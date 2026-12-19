// The editor's document (story 2.2): a script is a list of elements, one per paragraph, each with
// the id of its element in the script type (`sceneHeading`, `dialogue`, ...), plus forced page
// breaks. Text can be bold, italic or underlined (2.11), and nothing else. The same document shape
// serves every script type, so a type's elements are data (the `type` attribute), not one node
// each, and changing an element is one attribute change that merges cleanly (spike 2.S).
//
// Pasting (threat T3): the schema is the allow-list. Only these nodes and marks can be read from
// pasted HTML; any other tag, attribute, style, link, image or script is dropped. Text pasted from
// another app becomes action, or dialogue when the cursor is in dialogue (`pastedElement`). Text
// copied within the editor keeps its elements, checked against the script type.
import { Extension, Mark, Node, type Extensions } from '@tiptap/core';
import { Fragment, Slice, type Node as PmNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { ScriptType } from '../script-type-schema.ts';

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
	const { $head } = selection;
	const node = $head.parent.isTextblock ? $head.parent : $head.nodeBefore!;
	return node.attrs.type ?? node.type.name;
}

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
		addProseMirrorPlugins: () => [pastePlugin(type)]
	});

	return [Doc, Text, Element, PageBreak, Bold, Italic, Underline, Paste];
}

function pastePlugin(type: ScriptType): Plugin {
	// Whether the HTML being pasted was copied from this editor, which marks it with data-pm-slice.
	let fromEditor = false;
	const reset = () => {
		fromEditor = false;
		return false;
	};
	return new Plugin({
		key: new PluginKey('scriptPaste'),
		props: {
			handleDOMEvents: { paste: reset, drop: reset },
			transformPastedHTML(html) {
				fromEditor = html.includes('data-pm-slice');
				return html;
			},
			transformPasted(slice, view) {
				// Dragging within the editor moves its own elements.
				const internal = fromEditor || view.dragging !== null;
				fromEditor = false;
				const into = pastedElement(type, currentElement(view.state));
				return internal ? slice : asElement(slice, view, into);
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
