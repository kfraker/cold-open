import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { scriptType } from '../script-types.ts';
import type { MarkState } from './script-schema.ts';
import ScriptEditor from './ScriptEditor.svelte';
import { isApple } from './shortcuts.ts';
import { UNDO_PAUSE } from './undo.ts';

// Bold, italic and underline in the script editor (story 2.11): Ctrl or ⌘ + B, I and U toggle the
// selection, or the text typed next; the top bar and phone toolbar are told which are active, and
// undo takes back a toggle on its own, like any other change that isn't typing.

const feature = scriptType('feature')!;
const textbox = page.getByRole('textbox', { name: 'Script' });
const editor = () => (textbox.element() as HTMLElement & { editor: Editor }).editor;
const marksAt = (pos: number) =>
	editor()
		.state.doc.resolve(pos)
		.marks()
		.map((mark) => mark.type.name);

const mod = () => (isApple(navigator.platform) ? 'Meta' : 'Control');
const press = (keys: string) => userEvent.keyboard(keys);
const toggleBold = () => press(`{${mod()}>}b{/${mod()}}`);
const toggleItalic = () => press(`{${mod()}>}i{/${mod()}}`);
const toggleUnderline = () => press(`{${mod()}>}u{/${mod()}}`);
const undo = () => press(`{${mod()}>}z{/${mod()}}`);
const pause = () => new Promise((done) => setTimeout(done, UNDO_PAUSE + 100));

async function renderEditor() {
	const onmarks = vi.fn<(active: MarkState) => void>();
	const { component } = await render(ScriptEditor, {
		type: feature,
		label: 'Script',
		onelement: () => {},
		onmarks
	});
	await expect.element(textbox).toHaveFocus();
	return { component, onmarks };
}

describe('bold, italic and underline', () => {
	it('toggles on the selection with Ctrl or ⌘ + B, I and U', async () => {
		await renderEditor();
		await press('Loud noise.');
		editor().view.dispatch(
			editor().state.tr.setSelection(TextSelection.create(editor().state.doc, 1, 5))
		);
		await toggleBold();
		expect(marksAt(2)).toEqual(['bold']);
		expect(marksAt(7)).toEqual([]);
		await toggleItalic();
		expect(marksAt(2)).toEqual(['bold', 'italic']);
		await toggleUnderline();
		expect(marksAt(2)).toEqual(['bold', 'italic', 'underline']);
		await toggleBold();
		expect(marksAt(2)).toEqual(['italic', 'underline']);
	});

	it('toggles the text typed next, with nothing selected', async () => {
		await renderEditor();
		await press('Before ');
		await toggleBold();
		await press('after');
		expect(marksAt(editor().state.doc.content.size - 1)).toEqual(['bold']);
		expect(marksAt(2)).toEqual([]);
	});

	it('never runs past the end of an element, even selected across two', async () => {
		await renderEditor();
		await press('One{Enter}');
		await press('Two');
		editor().view.dispatch(
			editor().state.tr.setSelection(TextSelection.create(editor().state.doc, 0, 9))
		);
		await toggleBold();
		const [first, second] = editor().state.doc.children;
		expect(first!.firstChild!.marks.map((mark) => mark.type.name)).toEqual(['bold']);
		expect(second!.firstChild!.marks.map((mark) => mark.type.name)).toEqual(['bold']);
	});

	it('toggles from the top bar’s and phone toolbar’s buttons, and goes back to the script', async () => {
		const { component } = await renderEditor();
		await press('Word');
		editor().view.dispatch(
			editor().state.tr.setSelection(TextSelection.create(editor().state.doc, 1, 5))
		);
		const button = document.createElement('button');
		document.body.append(button);
		try {
			button.focus();
			component.toggleBold();
			expect(marksAt(2)).toEqual(['bold']);
			await expect.element(textbox).toHaveFocus();
			button.focus();
			component.toggleItalic();
			expect(marksAt(2)).toEqual(['bold', 'italic']);
			await expect.element(textbox).toHaveFocus();
			button.focus();
			component.toggleUnderline();
			expect(marksAt(2)).toEqual(['bold', 'italic', 'underline']);
			await expect.element(textbox).toHaveFocus();
		} finally {
			button.remove();
		}
	});

	it('tells the top bar and phone toolbar which are active, only when that changes', async () => {
		const { onmarks } = await renderEditor();
		expect(onmarks).toHaveBeenLastCalledWith({ bold: false, italic: false, underline: false });
		onmarks.mockClear();
		await press('Word');
		expect(onmarks).not.toHaveBeenCalled();
		editor().view.dispatch(
			editor().state.tr.setSelection(TextSelection.create(editor().state.doc, 1, 5))
		);
		await toggleBold();
		expect(onmarks).toHaveBeenLastCalledWith({ bold: true, italic: false, underline: false });
	});

	it('is undone on its own, like any other change that isn’t typing', async () => {
		await renderEditor();
		await press('Word');
		await pause();
		editor().view.dispatch(
			editor().state.tr.setSelection(TextSelection.create(editor().state.doc, 1, 5))
		);
		await toggleBold();
		// Collapsed to the end, as a writer would leave it after seeing the selection turn bold.
		editor().view.dispatch(
			editor().state.tr.setSelection(TextSelection.create(editor().state.doc, 5))
		);
		await press(' more');
		expect(editor().state.doc.textContent).toBe('Word more');
		await undo();
		expect(editor().state.doc.textContent).toBe('Word');
		expect(marksAt(2)).toEqual(['bold']);
		await undo();
		expect(marksAt(2)).toEqual([]);
		await undo();
		expect(editor().state.doc.textContent).toBe('');
	});
});
