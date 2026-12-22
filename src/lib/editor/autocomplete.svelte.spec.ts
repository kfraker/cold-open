import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { scriptType } from '../script-types.ts';
import ScriptEditor from './ScriptEditor.svelte';

// Auto-complete in the script editor (story 2.5), with real keys, clicks, copy and paste. What's
// suggested is tested in suggest.spec.ts; these test the list, its keys and the extensions.

const feature = scriptType('feature')!;
const textbox = page.getByRole('textbox', { name: 'Script' });
const listbox = page.getByRole('listbox', { name: 'Suggestions' });
const options = listbox.getByRole('option');

async function renderEditor() {
	await render(ScriptEditor, { type: feature, label: 'Script', onelement: () => {} });
	await expect.element(textbox).toHaveFocus();
}
const editor = () => (textbox.element() as HTMLElement & { editor: Editor }).editor;
const lines = () =>
	editor().state.doc.children.map((node) =>
		node.isTextblock
			? [node.attrs.type, node.textContent, node.attrs.extension].filter((part) => part !== null)
			: node.type.name
	);
const optionTexts = () => options.elements().map((option) => option.textContent);
const selected = () => listbox.getByRole('option', { selected: true });

type Element = [string, string, string?] | 'pageBreak';
/**
 * Replaces the script with these elements (`[id, text, extension]`, or `'pageBreak'`), with the
 * cursor at the end of the last.
 */
function script(elements: Element[]) {
	editor().commands.setContent({
		type: 'doc',
		content: elements.map((element) =>
			element === 'pageBreak'
				? { type: 'pageBreak' }
				: {
						type: 'element',
						attrs: { type: element[0], extension: element[2] ?? null },
						content: element[1] ? [{ type: 'text', text: element[1] }] : []
					}
		)
	});
	const { doc } = editor().state;
	editor().view.dispatch(
		editor().state.tr.setSelection(TextSelection.atEnd(doc)).setMeta('addToHistory', false)
	);
}
const cast: Element[] = [
	['character', 'MARCUS'],
	['dialogue', 'Hello.'],
	['character', 'MAREN'],
	['dialogue', 'Hi.'],
	['character', 'MAREN'],
	['dialogue', 'Again.'],
	'pageBreak'
];

/** The letters in bold in the first suggestion: the ones typed. */
const boldLetters = () => options.first().element().querySelector('strong')?.textContent;
/** Copies the selection as the browser would, and returns the text that went on the clipboard. */
function copyText() {
	const clipboardData = new DataTransfer();
	textbox
		.element()
		.dispatchEvent(new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }));
	return clipboardData.getData('text/plain');
}
/** Pastes HTML as the browser would. */
function pasteHTML(html: string) {
	const clipboardData = new DataTransfer();
	clipboardData.setData('text/html', html);
	textbox
		.element()
		.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
}

afterEach(() => {
	document.adoptedStyleSheets = [];
});

describe('the list of suggestions', () => {
	it('opens as a name is typed, with the most used first and ready to choose', async () => {
		await renderEditor();
		script([...cast, ['character', '']]);
		await expect.element(listbox).not.toBeInTheDocument();
		await userEvent.keyboard('m');
		await expect.element(listbox).toBeVisible();
		await expect.poll(optionTexts).toEqual(['MAREN', 'MARCUS']);
		// The typed letters are in bold.
		await expect.poll(boldLetters).toBe('M');
		await expect.element(selected()).toHaveTextContent('MAREN');
		await expect.element(textbox).toHaveAttribute('aria-controls', listbox.element().id);
		await expect
			.element(textbox)
			.toHaveAttribute('aria-activedescendant', options.first().element().id);
		await expect.element(page.getByText('2 suggestions')).toBeInTheDocument();
		// Even with extra spaces, as the names are compared.
		script([
			['character', 'OLD MAN'],
			['character', '']
		]);
		// The list is drawn just after each key, so the bold letters catch up a moment later.
		await userEvent.keyboard('old  ');
		await expect.element(options.first()).toHaveTextContent('OLD MAN');
		await userEvent.keyboard('m');
		await expect.element(options.first()).toHaveTextContent('OLD MAN');
		await expect.poll(boldLetters).toBe('OLD M');
	});

	it('moves with Up and Down, round from either end, and chooses with Enter', async () => {
		await renderEditor();
		script([...cast, ['character', 'm']]);
		await userEvent.keyboard('a');
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(selected()).toHaveTextContent('MARCUS');
		await expect
			.element(textbox)
			.toHaveAttribute('aria-activedescendant', options.nth(1).element().id);
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(selected()).toHaveTextContent('MAREN');
		await userEvent.keyboard('{ArrowUp}');
		await expect.element(selected()).toHaveTextContent('MARCUS');
		await userEvent.keyboard('{ArrowUp}');
		await expect.element(selected()).toHaveTextContent('MAREN');
		await userEvent.keyboard('{ArrowDown}{Enter}');
		expect(lines().at(-1)).toEqual(['character', 'MARCUS']);
	});

	it('chooses with Tab, and a click, leaving the cursor in the script', async () => {
		await renderEditor();
		script([...cast, ['character', '']]);
		await userEvent.keyboard('m{Tab}');
		expect(lines().at(-1)).toEqual(['character', 'MAREN']);
		await expect.element(textbox).toHaveFocus();

		script([...cast, ['character', '']]);
		await userEvent.keyboard('m');
		await options.nth(1).click();
		expect(lines().at(-1)).toEqual(['character', 'MARCUS']);
		await expect.element(textbox).toHaveFocus();
	});

	it('closes with Escape, after which Tab stays in the script, and opens again on typing', async () => {
		await renderEditor();
		script([...cast, ['character', '']]);
		await userEvent.keyboard('m{Escape}');
		await expect.element(listbox).not.toBeInTheDocument();
		await expect.element(textbox).not.toHaveAttribute('aria-controls');
		await userEvent.keyboard('{Tab}');
		await expect.element(textbox).toHaveFocus();
		await userEvent.keyboard('a');
		await expect.element(listbox).toBeVisible();
	});

	it('closes when the cursor moves or the script loses focus', async () => {
		await renderEditor();
		script([...cast, ['character', '']]);
		await userEvent.keyboard('ma');
		await userEvent.keyboard('{ArrowLeft}');
		await expect.element(listbox).not.toBeInTheDocument();
		await userEvent.keyboard('{End}r');
		await expect.element(listbox).toBeVisible();
		(textbox.element() as HTMLElement).blur();
		await expect.element(listbox).not.toBeInTheDocument();
		// Losing focus with no list open changes nothing.
		textbox.element().dispatchEvent(new FocusEvent('blur'));
		expect(lines().at(-1)).toEqual(['character', 'mar']);
	});

	it('leaves Enter and Tab as usual when nothing in it is chosen, or with Shift or Control', async () => {
		await renderEditor();
		script([...cast, ['character', '']]);
		await userEvent.keyboard('mar');
		await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
		await userEvent.keyboard('{Control>}{Enter}{/Control}');
		expect(lines().at(-1)).toEqual(['character', 'mar']);
		await expect.element(selected()).toHaveTextContent('MAREN');

		// MAREN is typed in full, so nothing is chosen, and Enter goes on to the dialogue.
		script([...cast, ['character', 'MARE']]);
		await userEvent.keyboard('N');
		await expect.element(listbox).not.toBeInTheDocument();
		await userEvent.keyboard('{Enter}');
		expect(lines().slice(-2)).toEqual([
			['character', 'MAREN'],
			['dialogue', '']
		]);
	});

	// Found in review: Ctrl + 3 on "MAR" readied MARCUS, so the next Enter replaced the line.
	it('opens for typing, not for a change of element', async () => {
		await renderEditor();
		script([...cast, ['action', 'mar']]);
		await userEvent.keyboard('{Control>}3{/Control}');
		expect(lines().at(-1)).toEqual(['character', 'mar']);
		await expect.element(listbox).not.toBeInTheDocument();
		await userEvent.keyboard('c');
		await expect.element(selected()).toHaveTextContent('MARCUS');
	});

	it('says how many suggestions there are, one or more', async () => {
		await renderEditor();
		script([...cast, ['character', '']]);
		await userEvent.keyboard('marc');
		await expect.element(page.getByText('1 suggestion', { exact: true })).toBeInTheDocument();
	});

	it("doesn't move while a word is still being composed, as with an input method", async () => {
		await renderEditor();
		script([...cast, ['character', '']]);
		await userEvent.keyboard('m');
		const dom = textbox.element();
		dom.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
		dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
		dom.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
		await expect.element(selected()).toHaveTextContent('MAREN');
	});

	it('stays as it is through a change that is neither typing nor a move', async () => {
		await renderEditor();
		script([...cast, ['character', '']]);
		await userEvent.keyboard('m{ArrowDown}');
		editor().view.dispatch(editor().state.tr.setMeta('other', true));
		await expect.element(selected()).toHaveTextContent('MARCUS');
	});
});

describe('scene headings', () => {
	it('go from INT. to a known location to a time of day', async () => {
		await renderEditor();
		script([
			['sceneHeading', 'INT. KITCHEN - DAY'],
			['action', 'Steam.'],
			['sceneHeading', '']
		]);
		await userEvent.keyboard('i');
		await expect.poll(optionTexts).toEqual(['INT.', 'INT./EXT.']);
		await userEvent.keyboard('{Enter}k{Enter}n{Tab}');
		expect(lines().at(-1)).toEqual(['sceneHeading', 'INT. KITCHEN - NIGHT']);
		await expect.element(listbox).not.toBeInTheDocument();
	});
});

describe('extensions', () => {
	it('are offered once a name is chosen, stored apart from it, and shown after it', async () => {
		await renderEditor();
		script([...cast, ['character', '']]);
		await userEvent.keyboard('m{Enter}');
		await expect.poll(optionTexts).toEqual(['(V.O.)', '(O.S.)', "(CONT'D)"]);
		await expect.element(selected()).not.toBeInTheDocument();
		await expect.element(textbox).not.toHaveAttribute('aria-activedescendant');
		// None is chosen, so Down chooses the first.
		await userEvent.keyboard('{ArrowDown}{Enter}');
		expect(lines().at(-1)).toEqual(['character', 'MAREN', 'V.O.']);
		const line = page.getByText('MAREN').last().element();
		expect(line.getAttribute('data-extension')).toBe('V.O.');
		expect(getComputedStyle(line, '::after').content).toBe('" (V.O.)"');
	});

	it('are offered after a space, and Up chooses the last', async () => {
		await renderEditor();
		script([['character', 'MAREN']]);
		await userEvent.keyboard(' ');
		await expect.element(listbox).toBeVisible();
		await userEvent.keyboard('{ArrowUp}{Tab}');
		expect(lines()).toEqual([['character', 'MAREN', "CONT'D"]]);
	});

	// Found in review: the typed letters weren't in bold, as they are for names.
	it('show what is typed after the name in bold, with or without the bracket', async () => {
		await renderEditor();
		script([['character', 'MAREN']]);
		await userEvent.keyboard(' (v');
		await expect.element(options.first()).toHaveTextContent('(V.O.)');
		await expect.poll(boldLetters).toBe('(V');
		script([['character', 'MAREN']]);
		await userEvent.keyboard(' o');
		await expect.element(options.first()).toHaveTextContent('(O.S.)');
		await expect.poll(boldLetters).toBe('(O');
		script([['character', 'MAREN']]);
		await userEvent.keyboard(' ');
		await expect.element(options.first()).toHaveTextContent('(V.O.)');
		await expect.poll(boldLetters).toBe('');
	});

	it('go first with Backspace just after the name, then the name as usual', async () => {
		await renderEditor();
		script([['character', 'MAREN', 'O.S.']]);
		await userEvent.keyboard('{Backspace}');
		expect(lines()).toEqual([['character', 'MAREN']]);
		await userEvent.keyboard('{Backspace}');
		expect(lines()).toEqual([['character', 'MARE']]);
	});

	it('stay when Backspace deletes selected text', async () => {
		await renderEditor();
		script([['character', 'MAREN', 'O.S.']]);
		editor().commands.setTextSelection({ from: 4, to: 6 });
		await userEvent.keyboard('{Backspace}');
		expect(lines()).toEqual([['character', 'MAR', 'O.S.']]);
	});

	it('go with the end of the line when it is split, and when the line changes element', async () => {
		await renderEditor();
		script([['character', 'MAREN', 'V.O.']]);
		editor().commands.setTextSelection(4);
		await userEvent.keyboard('{Enter}');
		expect(lines()).toEqual([
			['character', 'MAR'],
			['character', 'EN', 'V.O.']
		]);
		await userEvent.keyboard('{Control>}2{/Control}');
		expect(lines()).toEqual([
			['character', 'MAR'],
			['action', 'EN']
		]);
	});

	it('go when an empty line changes element', async () => {
		await renderEditor();
		script([['character', '', 'V.O.']]);
		editor().commands.setTextSelection(1);
		// Backspace would take the extension; Enter changes the empty character line to action.
		await userEvent.keyboard('{Enter}');
		expect(lines()).toEqual([['action', '']]);
	});

	it('are copied as text in brackets after the name, unless only part of the line is', async () => {
		await renderEditor();
		script([['character', 'MAREN', 'V.O.'], ['dialogue', 'Hello.'], 'pageBreak']);
		editor().commands.selectAll();
		expect(copyText()).toBe('MAREN (V.O.)\n\nHello.');
		editor().commands.setTextSelection({ from: 1, to: 4 });
		expect(copyText()).toBe('MAR');
		editor().commands.setTextSelection({ from: 8, to: 12 });
		expect(copyText()).toBe('Hell');
		// Found in review: all of a name's text, as Shift + End selects it, left the extension out.
		editor().commands.setTextSelection({ from: 1, to: 6 });
		expect(copyText()).toBe('MAREN (V.O.)');
	});

	it("are pasted back from this editor, if they're in the type's list", async () => {
		await renderEditor();
		script([['action', '']]);
		pasteHTML(
			'<meta charset="utf-8"><div data-pm-slice="0 0 []" data-cold-open="">' +
				'<p data-type="character" data-extension="O.S.">MAREN</p>' +
				'<p data-type="character" data-extension="SHOUTING">MARCUS</p>' +
				// Found in review: only a character can have one.
				'<p data-type="action" data-extension="V.O.">Steam.</p>' +
				'<p data-type="unknown" data-extension="V.O.">Gulls.</p></div>'
		);
		expect(lines().slice(0, 4)).toEqual([
			['character', 'MAREN', 'O.S.'],
			['character', 'MARCUS'],
			['action', 'Steam.'],
			['sceneHeading', 'Gulls.']
		]);
	});
});
