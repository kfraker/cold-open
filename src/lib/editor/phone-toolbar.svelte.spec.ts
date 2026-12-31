import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { TextElement } from '../script-type-schema.ts';
import { scriptType } from '../script-types.ts';
import { elementName } from './element-styles.ts';
import PhoneToolbar from './PhoneToolbar.svelte';
import ScriptEditor from './ScriptEditor.svelte';

// The phone toolbar (story 2.9): Next in place of Tab, naming what it gives; the element picker,
// opening above; Undo and Redo; and a Text style menu (story 2.11) of Bold, Italic and Underline,
// ticking the ones active at the cursor. It closes after a choice, as the element picker does, and
// reopens for another. None of the direct buttons take the keyboard away from the script; opening
// a menu does, as choosing from it gives it back.

const feature = scriptType('feature')!;
const name = (id: string) => elementName(feature, id);
const textElements = feature.elements.filter(
	(element): element is TextElement => element.kind === 'text'
);

const props = (overrides: Partial<Parameters<typeof PhoneToolbar>[1]> = {}) => ({
	type: feature,
	current: 'action',
	next: 'character',
	can: { undo: false, redo: false },
	marks: { bold: false, italic: false, underline: false },
	apple: false,
	keyboard: 0,
	onnext: vi.fn(),
	onpick: vi.fn(),
	onundo: vi.fn(),
	onredo: vi.fn(),
	onbold: vi.fn(),
	onitalic: vi.fn(),
	onunderline: vi.fn(),
	...overrides
});
const button = (label: string | RegExp) => page.getByRole('button', { name: label });

describe('PhoneToolbar', () => {
	it('is a named group: Next naming what it gives, the element picker, Undo and Redo', async () => {
		const given = props({ can: { undo: true, redo: false } });
		await render(PhoneToolbar, given);
		await expect.element(page.getByRole('group', { name: 'Writing tools' })).toBeInTheDocument();
		// Named "Next: Character", which starts with what it shows, for voice control.
		await expect.element(button('Next: Character')).toBeEnabled();
		await expect.element(page.getByTestId('phone-next')).toHaveTextContent('Character');
		// Compact: the element alone, without the top bar's "Element" over it.
		await expect.element(page.getByTestId('phone-element')).toHaveTextContent('Action');
		expect(button('Element: Action').element().querySelector('.eyebrow')).toBeNull();
		await expect.element(button('Undo')).toBeEnabled();
		await expect.element(button('Redo')).toBeDisabled();

		await button('Next: Character').click();
		await button('Undo').click();
		expect(given.onnext).toHaveBeenCalledOnce();
		expect(given.onundo).toHaveBeenCalledOnce();
		expect(given.onredo).not.toHaveBeenCalled();
	});

	describe('the Text style menu', () => {
		// Each row's accessible name also has its shortcut ("Bold Ctrl+B"), so matched by the start.
		const bold = () => button(/^Bold/);
		const italic = () => button(/^Italic/);
		const underline = () => button(/^Underline/);
		const open = async () => button('Text style').click();

		it('lists Bold, Italic and Underline, ticked and pressed where active', async () => {
			const given = props({ marks: { bold: true, italic: false, underline: true } });
			const { rerender } = await render(PhoneToolbar, given);
			await open();
			await expect.element(bold()).toHaveAttribute('aria-pressed', 'true');
			await expect.element(italic()).toHaveAttribute('aria-pressed', 'false');
			await expect.element(underline()).toHaveAttribute('aria-pressed', 'true');
			expect(bold().element().textContent).toContain('✓');
			expect(italic().element().textContent).not.toContain('✓');
			// Shown with the keyboard shortcut, for a phone with one attached.
			expect(bold().element().textContent).toContain('Ctrl+B');
			await rerender(props({ marks: { bold: false, italic: true, underline: false } }));
			await expect.element(italic()).toHaveAttribute('aria-pressed', 'true');
			expect(italic().element().textContent).toContain('✓');
		});

		it('tells which was chosen, and closes, as the element picker does', async () => {
			const given = props();
			const { container } = await render(PhoneToolbar, given);
			// Low enough on the page for the menu to fit above, as the element picker's test does.
			container.style.paddingTop = '24rem';
			await open();
			await bold().click();
			expect(given.onbold).toHaveBeenCalledOnce();
			await expect.element(bold()).not.toBeInTheDocument();
			// Reopens for another choice.
			await open();
			await italic().click();
			expect(given.onitalic).toHaveBeenCalledOnce();
			await open();
			await underline().click();
			expect(given.onunderline).toHaveBeenCalledOnce();
		});

		it('closes with Escape, as the element picker does', async () => {
			const { container } = await render(PhoneToolbar, props());
			container.style.paddingTop = '24rem';
			await open();
			await expect.element(bold()).toBeVisible();
			await userEvent.keyboard('{Escape}');
			await expect.element(bold()).not.toBeInTheDocument();
		});
	});

	it('greys out Next where Tab would do nothing, named plainly', async () => {
		await render(PhoneToolbar, props({ next: undefined, can: { undo: false, redo: true } }));
		await expect.element(button(/^Next$/)).toBeDisabled();
		await expect.element(page.getByTestId('phone-next')).toHaveTextContent('');
		await expect.element(button('Undo')).toBeDisabled();
		await expect.element(button('Redo')).toBeEnabled();
	});

	it('changes Next as the cursor moves, greying it out and back', async () => {
		const { rerender } = await render(PhoneToolbar, props());
		await expect.element(button('Next: Character')).toBeEnabled();
		await rerender(props({ next: undefined }));
		await expect.element(button(/^Next$/)).toBeDisabled();
		await expect.element(page.getByTestId('phone-next')).toHaveTextContent('');
		await rerender(props({ next: 'parenthetical' }));
		await expect.element(button('Next: Parenthetical')).toBeEnabled();
	});

	it('keeps the focus in the script when Next, Undo or Redo is pressed, so the keyboard stays', async () => {
		await render(PhoneToolbar, props({ can: { undo: true, redo: true } }));
		for (const label of ['Next: Character', 'Undo', 'Redo']) {
			const pressed = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
			button(label).element().dispatchEvent(pressed);
			expect(pressed.defaultPrevented, label).toBe(true);
		}
	});

	it('opens the element list above, and says which element was chosen', async () => {
		const given = props();
		const { container } = await render(PhoneToolbar, given);
		// Low enough on the page for the list to fit above.
		container.style.paddingTop = '24rem';
		await button('Element: Action').click();
		const choice = page.getByRole('button', { name: /^✓? ?Dialogue/ });
		await expect.element(choice).toBeVisible();
		const list = choice.element().parentElement!.getBoundingClientRect();
		const opener = button('Element: Action').element().getBoundingClientRect();
		expect(list.bottom).toBeLessThanOrEqual(opener.top);
		await choice.click();
		expect(given.onpick).toHaveBeenCalledWith('dialogue');
	});

	it('fills what the keyboard covers below its buttons, so they sit just above it', async () => {
		const { rerender } = await render(PhoneToolbar, props());
		const toolbar = page.getByRole('group', { name: 'Writing tools' }).element();
		const padding = () => parseFloat(getComputedStyle(toolbar).paddingBottom);
		const without = padding();
		await rerender(props({ keyboard: 300 }));
		expect(padding()).toBeCloseTo(without + 300);
	});
});

// Next in the editor: the same rules as Tab, from the script type's definition, so a rule added
// there is tested here too.
const textbox = page.getByRole('textbox', { name: 'Script' });
const editor = () => (textbox.element() as HTMLElement & { editor: Editor }).editor;
const types = () => editor().state.doc.children.map((node) => node.attrs.type);
const texts = () => editor().state.doc.children.map((node) => node.textContent);

async function renderEditor() {
	const onnext = vi.fn<(target: string | undefined) => void>();
	const { component } = await render(ScriptEditor, {
		type: feature,
		label: 'Script',
		onelement: () => {},
		onnext
	});
	await expect.element(textbox).toHaveFocus();
	return { component, onnext };
}

/** Replaces the script with these lines, with the cursor at the end of the last or at `offset`. */
function script(lines: [string, string][], offset?: number) {
	editor().commands.setContent({
		type: 'doc',
		content: lines.map(([type, text]) => ({
			type: 'element',
			attrs: { type },
			content: text ? [{ type: 'text', text }] : []
		}))
	});
	const { doc } = editor().state;
	const last = doc.lastChild!;
	const pos = doc.content.size - 1 - last.content.size + (offset ?? last.content.size);
	editor().view.dispatch(editor().state.tr.setSelection(TextSelection.create(doc, pos)));
}

describe('Next, as Tab', () => {
	for (const element of textElements) {
		const { tab, tabAtEnd } = element.keys;
		describe(element.name, () => {
			it(
				tab
					? `on an empty line, offers and gives ${name(tab)}`
					: 'on an empty line, offers nothing and does nothing',
				async () => {
					const { component, onnext } = await renderEditor();
					script([
						['action', 'Before.'],
						[element.id, '']
					]);
					expect(onnext).toHaveBeenLastCalledWith(tab);
					textbox.element().blur();
					component.nextLine();
					expect(types()).toEqual(['action', tab ?? element.id]);
					// Back in the script.
					await expect.element(textbox).toHaveFocus();
				}
			);

			it(
				tabAtEnd
					? `at the end of a line, offers and starts a new ${name(tabAtEnd)} line`
					: 'at the end of a line, offers nothing and does nothing',
				async () => {
					const { component, onnext } = await renderEditor();
					script([[element.id, 'Words']]);
					expect(onnext).toHaveBeenLastCalledWith(tabAtEnd);
					component.nextLine();
					expect(types()).toEqual(tabAtEnd ? [element.id, tabAtEnd] : [element.id]);
					expect(texts()[0]).toBe('Words');
				}
			);
		});
	}

	it('offers nothing in the middle of a line, or with text selected', async () => {
		const { component, onnext } = await renderEditor();
		script([['dialogue', 'Hi there.']], 2);
		expect(onnext).toHaveBeenLastCalledWith(undefined);
		component.nextLine();
		expect(types()).toEqual(['dialogue']);

		const { state, view } = editor();
		view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, 1, 10)));
		expect(onnext).toHaveBeenLastCalledWith(undefined);
		component.nextLine();
		expect(texts()).toEqual(['Hi there.']);
	});

	it('is told at the start, before any change', async () => {
		const { onnext } = await renderEditor();
		// A new script's scene heading gives action.
		expect(onnext).toHaveBeenCalledWith('action');
	});

	it('is undone like Tab, in one step', async () => {
		const { component } = await renderEditor();
		script([['dialogue', 'Hi.']]);
		component.nextLine();
		expect(types()).toEqual(['dialogue', 'parenthetical']);
		component.undoChange();
		expect(types()).toEqual(['dialogue']);
	});
});

describe('showCursor', () => {
	it('scrolls the cursor into view while typing, and leaves the page alone otherwise', async () => {
		const { component } = await renderEditor();
		const dispatch = vi.spyOn(editor().view, 'dispatch');
		component.showCursor();
		expect(dispatch).toHaveBeenCalledOnce();
		expect(dispatch.mock.calls[0]![0].scrolledIntoView).toBe(true);

		// The writer has moved on, to a button elsewhere.
		const elsewhere = document.body.appendChild(document.createElement('button'));
		elsewhere.focus();
		dispatch.mockClear();
		component.showCursor();
		elsewhere.remove();
		expect(dispatch).not.toHaveBeenCalled();
	});
});
