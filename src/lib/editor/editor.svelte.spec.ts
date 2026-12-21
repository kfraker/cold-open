import type { Editor } from '@tiptap/core';
import { Slice, Fragment } from '@tiptap/pm/model';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { ScriptType } from '../script-type-schema.ts';
import { scriptType } from '../script-types.ts';
import ScriptEditor from './ScriptEditor.svelte';
import { pastedElement } from './script-schema.ts';

// The script editor (story 2.2) in a real browser: each element's look, the current element, and
// pasting (threat T3), through real paste events.

const feature = scriptType('feature')!;
const textbox = page.getByRole('textbox', { name: 'Script' });

async function renderEditor(type: ScriptType = feature) {
	const onelement = vi.fn();
	const { unmount } = await render(ScriptEditor, { type, label: 'Script', onelement });
	return { unmount, onelement };
}
/** TipTap keeps the editor on its element, for tests like these. */
const editor = () => (textbox.element() as HTMLElement & { editor: Editor }).editor;
const elements = () => editor().getJSON().content!;
const types = () => elements().map((node) => node.attrs?.type ?? node.type);
const currentType = () => editor().state.selection.$head.parent.attrs.type;
/** The text of each element. */
const texts = () => editor().state.doc.children.map((node) => node.textContent);

/** Pastes as the browser would, with these kinds of data on the clipboard. */
function paste(data: Record<string, string>) {
	const clipboardData = new DataTransfer();
	for (const [kind, value] of Object.entries(data)) clipboardData.setData(kind, value);
	textbox
		.element()
		.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
}
/** Copies the selection as the browser would, and returns what went on the clipboard. */
function copy() {
	const clipboardData = new DataTransfer();
	textbox
		.element()
		.dispatchEvent(new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }));
	return { 'text/html': clipboardData.getData('text/html') };
}
/** HTML as this editor copies it, so it keeps its elements. */
const fromEditor = (body: string) =>
	`<meta charset="utf-8"><div data-pm-slice="0 0 []" data-cold-open="">${body}</div>`;
/** HTML as another ProseMirror editor copies it: marked as a slice, but not as this editor's. */
const fromOtherEditor = (body: string) =>
	`<meta charset="utf-8"><div data-pm-slice="1 1 []">${body}</div>`;
const p = (type: string, text: string) => `<p data-type="${type}">${text}</p>`;

afterEach(() => {
	document.adoptedStyleSheets = [];
});

describe('ScriptEditor', () => {
	it('opens on an empty script whose one element is the starting one, ready to type', async () => {
		const { onelement } = await renderEditor();
		await expect.element(textbox).toHaveFocus();
		await expect.element(textbox).toHaveAttribute('aria-multiline', 'true');
		expect(types()).toEqual(['sceneHeading']);
		expect(onelement).toHaveBeenLastCalledWith('sceneHeading');
	});

	it("has the browser's own spell check switched on", async () => {
		await renderEditor();
		await expect.element(textbox).toHaveAttribute('spellcheck', 'true');
		expect((textbox.element() as HTMLElement).spellcheck).toBe(true);
	});

	it("shows each element with its type's indent, width, capitals and spacing", async () => {
		await renderEditor();
		paste({
			'text/html': fromEditor(
				p('sceneHeading', 'int. office - night') +
					p('character', 'maren') +
					p('dialogue', 'You told them.') +
					p('transition', 'cut to:')
			)
		});
		expect(types()).toEqual(['sceneHeading', 'character', 'dialogue', 'transition']);
		const style = (type: string) =>
			getComputedStyle(textbox.element().querySelector(`[data-type="${type}"]`)!);
		const inch = textbox.element().getBoundingClientRect().width / 8.5;
		const near = (px: string, inches: number) =>
			expect(parseFloat(px) / inch).toBeCloseTo(inches, 1);
		expect(style('sceneHeading').textTransform).toBe('uppercase');
		expect(style('sceneHeading').marginTop).toBe('0px');
		near(style('character').marginLeft, 2.3);
		near(style('character').marginTop, 1 / 6);
		expect(style('character').textTransform).toBe('uppercase');
		near(style('dialogue').marginLeft, 1);
		near(style('dialogue').maxWidth, 3.5);
		expect(style('dialogue').marginTop).toBe('0px');
		expect(style('dialogue').textTransform).toBe('none');
		expect(style('transition').textAlign).toBe('right');
		// Capitals are shown, and the text is kept as typed.
		expect(texts()[0]).toBe('int. office - night');
	});

	it('tells the page which element the cursor is in, or that a page break is selected', async () => {
		const { onelement } = await renderEditor();
		// Whole elements copied in the editor replace the empty one they're pasted into.
		paste({ 'text/html': fromEditor(p('action', 'Rain.') + '<hr data-type="pageBreak">') });
		expect(types()).toEqual(['action', 'pageBreak']);
		const view = editor().view;
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)));
		expect(onelement).toHaveBeenLastCalledWith('action');
		const breakAt = view.state.doc.content.size - 1;
		view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, breakAt)));
		expect(onelement).toHaveBeenLastCalledWith('pageBreak');
	});

	it('names the last element when the whole script is selected', async () => {
		const { onelement } = await renderEditor();
		paste({ 'text/html': fromEditor(p('action', 'Rain.') + p('dialogue', 'Hi.')) });
		editor().commands.selectAll();
		expect(onelement).toHaveBeenLastCalledWith('dialogue');
		editor().commands.setTextSelection(editor().state.doc.content.size - 1);
		paste({ 'text/html': fromEditor('<hr data-type="pageBreak">') });
		editor().commands.selectAll();
		expect(types().at(-1)).toBe('pageBreak');
		expect(onelement).toHaveBeenLastCalledWith('pageBreak');
	});

	it('gives an unknown element copied from the editor the starting element', async () => {
		await renderEditor();
		paste({ 'text/html': fromEditor(p('action', 'Rain.') + p('chorus', 'La la.')) });
		expect(types()).toEqual(['action', 'sceneHeading']);
	});

	// Owner's request (2026-12-20): the page asks before leaving with changes that would be lost.
	it('tells the page whether the script differs from the one it opened', async () => {
		const onchange = vi.fn();
		await render(ScriptEditor, { type: feature, label: 'Script', onelement: () => {}, onchange });
		await expect.element(textbox).toHaveFocus();
		expect(onchange).not.toHaveBeenCalled();
		await userEvent.keyboard('Gone');
		expect(onchange).toHaveBeenLastCalledWith(true);
		await userEvent.keyboard('{Backspace}{Backspace}{Backspace}{Backspace}');
		expect(onchange).toHaveBeenLastCalledWith(false);
		// Moving the cursor isn't a change.
		const calls = onchange.mock.calls.length;
		await userEvent.keyboard('{ArrowLeft}');
		expect(onchange).toHaveBeenCalledTimes(calls);
	});

	it('needs no one told about changes', async () => {
		await renderEditor();
		await expect.element(textbox).toHaveFocus();
		await userEvent.keyboard('Words');
		expect(texts()).toEqual(['Words']);
	});

	it('removes its own styles when it closes', async () => {
		const { unmount } = await renderEditor();
		expect(document.adoptedStyleSheets).toHaveLength(1);
		await unmount();
		expect(document.adoptedStyleSheets).toHaveLength(0);
	});
});

describe('pasting from another app (threat T3)', () => {
	it('makes pasted text action, keeping only bold, italic and underline', async () => {
		// The first line joins the element it's pasted into; the lines after it become action.
		await renderEditor();
		paste({
			'text/html':
				'<h1 style="font-size:72px;color:red">Big <strong>bold</strong></h1>' +
				'<p class="x" data-type="sceneHeading"><em>sideways</em> <u>under</u> plain ' +
				'<b>bee</b> <i>eye</i></p>'
		});
		expect(types()).toEqual(['sceneHeading', 'action']);
		const html = textbox.element().innerHTML;
		expect(html).toContain('<strong>bold</strong>');
		expect(html).toContain('<em>sideways</em>');
		expect(html).toContain('<u>under</u>');
		expect(html).toContain('<strong>bee</strong> <em>eye</em>');
		expect(html).not.toMatch(/style=|class="x"|font-size|color/);
	});

	it('reads bold, italic and underline from styles, as word processors write them', async () => {
		await renderEditor();
		// Google Docs wraps everything in a <b> that isn't bold.
		paste({
			'text/html':
				'<b style="font-weight:normal"><p><span style="font-weight:700">heavy</span> ' +
				'<span style="font-style:italic">slanted</span> ' +
				'<span style="text-decoration:underline">lined</span> ' +
				'<span style="text-decoration-line:underline">also</span> ' +
				'<i style="font-style:normal">upright</i> light</p></b>'
		});
		const html = textbox.element().innerHTML;
		expect(html).toContain('<strong>heavy</strong>');
		expect(html).toContain('<em>slanted</em>');
		expect(html).toContain('<u>lined</u>');
		expect(html).toContain('<u>also</u>');
		expect(html).toContain('upright light');
		expect(html).not.toContain('<strong>upright');
		expect(html).not.toContain('<em>upright');
	});

	it('keeps nothing else: no scripts, images, links, tables, fonts or colours', async () => {
		await renderEditor();
		const ran = vi.fn();
		Object.assign(window, { __pasteRan: ran });
		paste({
			'text/html':
				'<script>window.__pasteRan()</script>' +
				'<img src="x" onerror="window.__pasteRan()">' +
				'<p onclick="window.__pasteRan()"><a href="javascript:window.__pasteRan()">link</a> ' +
				'<font face="Comic Sans" color="red">font</font> <s>struck</s> <sup>up</sup></p>' +
				'<table><tr><td>cell</td></tr></table>' +
				'<style>p { color: red }</style>' +
				'<iframe src="https://example.com"></iframe>' +
				'<hr data-type="pageBreak">'
		});
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(ran).not.toHaveBeenCalled();
		expect(types().every((type) => type === 'action' || type === 'sceneHeading')).toBe(true);
		expect(types()).not.toContain('pageBreak');
		const html = textbox.element().innerHTML;
		expect(html).toContain('link font struck up');
		expect(html).toContain('cell');
		expect(html).not.toMatch(/<(script|img|a|font|s|sup|table|td|style|iframe|hr)\b/);
		expect(html).not.toMatch(/onerror|onclick|javascript:|href|src=/);
		Reflect.deleteProperty(window, '__pasteRan');
	});

	it('pastes plain text as action, one element per line', async () => {
		await renderEditor();
		paste({ 'text/plain': 'First line.\nSecond line.' });
		expect(types()).toEqual(['sceneHeading', 'action']);
		expect(texts()).toEqual(['First line.', 'Second line.']);
	});

	it('pastes as dialogue when the cursor is in dialogue', async () => {
		await renderEditor();
		paste({ 'text/html': fromEditor(p('character', 'MAREN') + p('dialogue', 'Hi.')) });
		const view = editor().view;
		view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
		paste({ 'text/plain': ' There.\nAnd here.' });
		expect(types()).toEqual(['character', 'dialogue', 'dialogue']);
		expect(texts()[1]).toBe('Hi. There.');
	});

	it('keeps the elements of text copied in the editor and pasted back', async () => {
		await renderEditor();
		paste({ 'text/html': fromEditor(p('character', 'MAREN') + p('dialogue', 'Hi.')) });
		editor().commands.selectAll();
		const copied = copy();
		editor().commands.setTextSelection(editor().state.doc.content.size - 1);
		paste(copied);
		expect(types()).toEqual(['character', 'dialogue', 'character', 'dialogue']);
	});

	it('makes text copied from another editor like this one action, not its own elements', async () => {
		// Many apps are built on the same editor kit and mark what they copy the same way.
		await renderEditor();
		paste({ 'text/plain': 'Rain.' });
		paste({ 'text/html': fromOtherEditor('<p>First.</p><p>Second.</p>') });
		expect(types()).toEqual(['sceneHeading', 'action']);
		expect(texts()).toEqual(['Rain.First.', 'Second.']);
	});

	it('makes dropped text the element it is dropped on, not the one the cursor is in', async () => {
		await renderEditor();
		paste({ 'text/html': fromEditor(p('dialogue', 'Hi.') + p('action', 'Rain.')) });
		const view = editor().view;
		view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
		expect(currentType()).toBe('action');
		const dialogue = textbox
			.element()
			.querySelector('[data-type="dialogue"]')!
			.getBoundingClientRect();
		const dataTransfer = new DataTransfer();
		dataTransfer.setData('text/html', '<p>Dropped.</p><p>Two.</p>');
		textbox.element().dispatchEvent(
			new DragEvent('drop', {
				dataTransfer,
				clientX: dialogue.right - 1,
				clientY: dialogue.top + dialogue.height / 2,
				bubbles: true,
				cancelable: true
			})
		);
		expect(types()).toEqual(['dialogue', 'dialogue', 'action']);
		expect(texts()).toEqual(['Hi.Dropped.', 'Two.', 'Rain.']);
	});

	it('makes text dropped on a page break at the start of the script action', async () => {
		await renderEditor();
		paste({ 'text/html': fromEditor('<hr data-type="pageBreak">' + p('dialogue', 'Hi.')) });
		const view = editor().view;
		view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
		expect(currentType()).toBe('dialogue');
		const rule = textbox.element().querySelector('hr')!.getBoundingClientRect();
		const dataTransfer = new DataTransfer();
		dataTransfer.setData('text/html', '<p>Dropped.</p>');
		textbox.element().dispatchEvent(
			new DragEvent('drop', {
				dataTransfer,
				clientX: rule.left + 1,
				clientY: rule.top,
				bubbles: true,
				cancelable: true
			})
		);
		expect(types()).toEqual(['pageBreak', 'action', 'dialogue']);
		expect(texts()).toEqual(['', 'Dropped.', 'Hi.']);
	});

	it('pastes nothing when only a page break was copied from elsewhere', async () => {
		await renderEditor();
		paste({ 'text/html': '<hr data-type="pageBreak">' });
		expect(types()).toEqual(['sceneHeading']);
	});

	it('keeps text alone as it is, and leaves a drag within the editor as it was', async () => {
		await renderEditor();
		const view = editor().view;
		const { schema } = view.state;
		const transform = (slice: Slice) => {
			let out = slice;
			view.someProp('transformPasted', (f) => {
				out = f(out, view, false);
			});
			return out;
		};
		const text = new Slice(Fragment.from(schema.text('loose')), 0, 0);
		expect(transform(text).content.firstChild!.text).toBe('loose');
		const dragged = new Slice(
			Fragment.from(schema.nodes.element!.create({ type: 'dialogue' }, schema.text('Hi.'))),
			0,
			0
		);
		view.dragging = { slice: dragged, move: true };
		expect(transform(dragged).content.firstChild!.attrs.type).toBe('dialogue');
		view.dragging = null;
		expect(transform(dragged).content.firstChild!.attrs.type).toBe('action');
		// A drop starts afresh, as a paste does.
		textbox.element().dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true }));
	});
});

describe('pastedElement', () => {
	it('uses the starting element in a type without action', () => {
		const noAction = {
			...feature,
			elements: feature.elements.filter((element) => element.id !== 'action')
		};
		expect(pastedElement(noAction, 'sceneHeading')).toBe('sceneHeading');
		expect(pastedElement(feature, 'dialogue')).toBe('dialogue');
		expect(pastedElement(feature, 'character')).toBe('action');
		const noDialogue = {
			...feature,
			elements: feature.elements.filter((element) => element.id !== 'dialogue')
		};
		expect(pastedElement(noDialogue, 'dialogue')).toBe('action');
	});
});
