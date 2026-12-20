import type { Editor } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { ScriptType, TextElement } from '../script-type-schema.ts';
import { scriptType } from '../script-types.ts';
import { elementName } from './element-styles.ts';
import { elementShortcuts } from './shortcuts.ts';
import ScriptEditor from './ScriptEditor.svelte';

// Enter and Tab in the script editor (story 2.3), and Ctrl + 1–8 (story 2.4), pressed as real
// keys. The rules come from the script type's definition, and so do the tests: each rule of each
// element has one, so a rule added to the definition is tested without writing a test for it.

const feature = scriptType('feature')!;
const textbox = page.getByRole('textbox', { name: 'Script' });

async function renderEditor(type: ScriptType = feature) {
	await render(ScriptEditor, { type, label: 'Script', onelement: () => {} });
	await expect.element(textbox).toHaveFocus();
}
const editor = () => (textbox.element() as HTMLElement & { editor: Editor }).editor;
const types = () => editor().state.doc.children.map((node) => node.attrs.type ?? node.type.name);
const texts = () => editor().state.doc.children.map((node) => node.textContent);
/** The element the cursor is in, and how far into its text. */
const cursor = () => {
	const head = editor().state.selection.$head;
	return { element: head.index(0), type: head.parent.attrs.type, offset: head.parentOffset };
};

/**
 * Replaces the script with these elements (`[id, text]`, or `'pageBreak'`) and puts the cursor in
 * element `at`, at the end of its text or at `offset`.
 */
function script(elements: ([string, string] | 'pageBreak')[], at: number, offset?: number) {
	editor().commands.setContent({
		type: 'doc',
		content: elements.map((element) =>
			element === 'pageBreak'
				? { type: 'pageBreak' }
				: {
						type: 'element',
						attrs: { type: element[0] },
						content: element[1] ? [{ type: 'text', text: element[1] }] : []
					}
		)
	});
	const { doc } = editor().state;
	let start = 0;
	for (let i = 0; i < at; i++) start += doc.child(i).nodeSize;
	const pos = start + 1 + (offset ?? doc.child(at).content.size);
	editor().view.dispatch(editor().state.tr.setSelection(TextSelection.create(doc, pos)));
}

const name = (id: string) => elementName(feature, id);
const textElements = feature.elements.filter(
	(element): element is TextElement => element.kind === 'text'
);

afterEach(() => {
	document.adoptedStyleSheets = [];
	vi.restoreAllMocks();
});

describe('the rules in the definition', () => {
	for (const element of textElements) {
		const { keys } = element;
		describe(element.name, () => {
			it(`Enter at the end makes a new ${name(keys.enter)} line`, async () => {
				await renderEditor();
				script([[element.id, 'Words']], 0);
				await userEvent.keyboard('{Enter}');
				expect(types()).toEqual([element.id, keys.enter]);
				expect(texts()).toEqual(['Words', '']);
				expect(cursor()).toEqual({ element: 1, type: keys.enter, offset: 0 });
			});

			if (keys.emptyEnter)
				it(`Enter on an empty line changes it to ${name(keys.emptyEnter)}`, async () => {
					await renderEditor();
					script(
						[
							['action', 'Before.'],
							[element.id, '']
						],
						1
					);
					await userEvent.keyboard('{Enter}');
					expect(types()).toEqual(['action', keys.emptyEnter]);
					expect(cursor()).toEqual({ element: 1, type: keys.emptyEnter, offset: 0 });
				});

			for (const [rule, key] of [
				['tab', '{Tab}'],
				['shiftTab', '{Shift>}{Tab}{/Shift}']
			] as const) {
				const target = keys[rule];
				const pressed = rule === 'tab' ? 'Tab' : 'Shift+Tab';
				it(
					target
						? `${pressed} on an empty line changes it to ${name(target)}`
						: `${pressed} on an empty line leaves it as it is, in the script`,
					async () => {
						await renderEditor();
						script(
							[
								['action', 'Before.'],
								[element.id, '']
							],
							1
						);
						await userEvent.keyboard(key);
						expect(types()).toEqual(['action', target ?? element.id]);
						await expect.element(textbox).toHaveFocus();
					}
				);
			}

			it(
				keys.tabAtEnd
					? `Tab at the end of a line makes a new ${name(keys.tabAtEnd)} line`
					: 'Tab at the end of a line does nothing, in the script',
				async () => {
					await renderEditor();
					script([[element.id, 'Words']], 0);
					await userEvent.keyboard('{Tab}');
					expect(types()).toEqual(keys.tabAtEnd ? [element.id, keys.tabAtEnd] : [element.id]);
					expect(texts()[0]).toBe('Words');
					await expect.element(textbox).toHaveFocus();
				}
			);
		});
	}
});

describe('Enter', () => {
	it('splits a line in the middle, and both halves keep their element', async () => {
		await renderEditor();
		script([['character', 'MAREN']], 0, 3);
		await userEvent.keyboard('{Enter}');
		expect(types()).toEqual(['character', 'character']);
		expect(texts()).toEqual(['MAR', 'EN']);
		expect(cursor()).toEqual({ element: 1, type: 'character', offset: 0 });
	});

	it('at the start of a line, opens an empty one of the same element above it', async () => {
		await renderEditor();
		script([['dialogue', 'Hi.']], 0, 0);
		await userEvent.keyboard('{Enter}');
		expect(types()).toEqual(['dialogue', 'dialogue']);
		expect(texts()).toEqual(['', 'Hi.']);
	});

	it('replaces selected text first, then follows the rules', async () => {
		await renderEditor();
		script([['character', 'MAREN (V.O.)']], 0);
		const view = editor().view;
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 6, 13)));
		await userEvent.keyboard('{Enter}');
		expect(types()).toEqual(['character', 'dialogue']);
		expect(texts()).toEqual(['MAREN', '']);
	});

	it('with the whole script selected, replaces it with a new start', async () => {
		await renderEditor();
		script(
			[
				['action', 'One.'],
				['dialogue', 'Two.']
			],
			1
		);
		await userEvent.keyboard('{Control>}a{/Control}');
		await userEvent.keyboard('{Enter}');
		expect(types()).toEqual(['sceneHeading', 'action']);
		expect(texts()).toEqual(['', '']);
	});

	it("on an element the type doesn't know, follows the starting element's rules", async () => {
		await renderEditor();
		script([['montage', 'Words']], 0);
		await userEvent.keyboard('{Enter}');
		expect(types()).toEqual(['montage', 'action']);
		await userEvent.keyboard('{Tab}');
		expect(types()).toEqual(['montage', 'character']);
	});

	it('keeps bold going into the new line, as word processors do', async () => {
		await renderEditor();
		script([['action', 'Loud']], 0);
		editor().commands.toggleMark('bold');
		await userEvent.keyboard('{Enter}x');
		expect(
			editor()
				.state.doc.child(1)
				.firstChild!.marks.map((mark) => mark.type.name)
		).toEqual(['bold']);
	});

	it('on a selected page break, starts a scene after it', async () => {
		await renderEditor();
		script([['action', 'End.'], 'pageBreak'], 0);
		const view = editor().view;
		view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 6)));
		await userEvent.keyboard('{Enter}');
		expect(types()).toEqual(['action', 'pageBreak', 'sceneHeading']);
	});

	it('on an empty line in a type with no rule for it, starts a new line', async () => {
		const plain: ScriptType = {
			...feature,
			elements: feature.elements.map((element) =>
				element.kind === 'text' ? { ...element, keys: { enter: element.keys.enter } } : element
			)
		};
		await renderEditor(plain);
		script([['dialogue', '']], 0);
		await userEvent.keyboard('{Enter}');
		expect(types()).toEqual(['dialogue', 'action']);
	});
});

describe('Tab inside text', () => {
	it('does nothing in the middle of a line, even where Tab at the end would', async () => {
		await renderEditor();
		script([['dialogue', 'Hi there.']], 0, 2);
		await userEvent.keyboard('{Tab}');
		expect(types()).toEqual(['dialogue']);
		expect(texts()).toEqual(['Hi there.']);
	});

	it('does nothing on a selected page break', async () => {
		await renderEditor();
		script([['action', 'End.'], 'pageBreak'], 0);
		const view = editor().view;
		view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 6)));
		await userEvent.keyboard('{Tab}');
		expect(types()).toEqual(['action', 'pageBreak']);
		await expect.element(textbox).toHaveFocus();
	});
});

describe('leaving the script with the keyboard (no keyboard trap)', () => {
	it('tells screen readers how Tab works and how to leave', async () => {
		await renderEditor();
		await expect
			.element(textbox)
			.toHaveAccessibleDescription(
				'Enter and Tab change the element, and so do Control 1 to 8. To leave the script, press Escape, then Tab. Control slash lists the keyboard shortcuts.'
			);
	});

	it('Escape, then Tab or Shift+Tab, moves focus out of the script', async () => {
		const before = document.createElement('button');
		document.body.prepend(before);
		await renderEditor();
		const after = document.body.appendChild(document.createElement('button'));
		before.textContent = 'Before';
		after.textContent = 'After';
		script([['action', '']], 0);
		await userEvent.keyboard('{Escape}{Tab}');
		await expect.element(page.getByRole('button', { name: 'After' })).toHaveFocus();
		expect(types()).toEqual(['action']);
		(textbox.element() as HTMLElement).focus();
		await expect.element(textbox).toHaveFocus();
		await userEvent.keyboard('{Escape}{Shift>}{Tab}{/Shift}');
		await expect.element(page.getByRole('button', { name: 'Before' })).toHaveFocus();
		before.remove();
		after.remove();
	});

	it('only for the next key: typing after Escape puts Tab back to changing elements', async () => {
		await renderEditor();
		script([['action', '']], 0);
		await userEvent.keyboard('{Escape}x{Backspace}{Tab}');
		expect(types()).toEqual(['character']);
		await expect.element(textbox).toHaveFocus();
	});

	it('a key the editor handles itself, such as Enter, also puts Tab back', async () => {
		await renderEditor();
		script([['action', '']], 0);
		// Enter on the empty action makes it a scene heading, and Tab then makes that action.
		await userEvent.keyboard('{Escape}{Enter}{Tab}');
		expect(types()).toEqual(['action']);
		await expect.element(textbox).toHaveFocus();
	});

	it('so does clicking in the script', async () => {
		await renderEditor();
		script([['action', '']], 0);
		await userEvent.keyboard('{Escape}');
		await textbox.click();
		await userEvent.keyboard('{Tab}');
		expect(types()).toEqual(['character']);
		await expect.element(textbox).toHaveFocus();
	});

	it('but Ctrl, Alt or another modifier on its own does not, as screen reader users press them', async () => {
		await renderEditor();
		const after = document.body.appendChild(document.createElement('button'));
		after.textContent = 'After';
		script([['action', '']], 0);
		await userEvent.keyboard('{Escape}{Control}{Alt}{CapsLock}{CapsLock}{Tab}');
		await expect.element(page.getByRole('button', { name: 'After' })).toHaveFocus();
		expect(types()).toEqual(['action']);
		after.remove();
	});

	it('and leaving the script resets it', async () => {
		await renderEditor();
		script([['action', '']], 0);
		await userEvent.keyboard('{Escape}');
		(textbox.element() as HTMLElement).blur();
		(textbox.element() as HTMLElement).focus();
		await expect.element(textbox).toHaveFocus();
		await userEvent.keyboard('{Tab}');
		expect(types()).toEqual(['character']);
	});
});

describe('Backspace', () => {
	it('at the start of an empty line removes it, back to the end of the line before', async () => {
		await renderEditor();
		script(
			[
				['action', 'Before.'],
				['dialogue', ''],
				['action', 'After.']
			],
			1
		);
		await userEvent.keyboard('{Backspace}');
		expect(types()).toEqual(['action', 'action']);
		expect(cursor()).toEqual({ element: 0, type: 'action', offset: 7 });
	});

	it('removes an empty first line, moving to the start of the next', async () => {
		await renderEditor();
		script(
			[
				['sceneHeading', ''],
				['action', 'Rain.']
			],
			0
		);
		await userEvent.keyboard('{Backspace}');
		expect(types()).toEqual(['action']);
		expect(cursor()).toEqual({ element: 0, type: 'action', offset: 0 });
	});

	it('removes an empty line after a page break, keeping the break', async () => {
		await renderEditor();
		script([['action', 'End.'], 'pageBreak', ['sceneHeading', '']], 2);
		await userEvent.keyboard('{Backspace}');
		expect(types()).toEqual(['action', 'pageBreak']);
		expect(editor().state.selection).toBeInstanceOf(NodeSelection);
	});

	it('leaves the only line there is to type in, even beside a page break', async () => {
		await renderEditor();
		script(['pageBreak', ['action', '']], 1);
		await userEvent.keyboard('{Backspace}');
		expect(types()).toEqual(['pageBreak', 'action']);
		script([['action', ''], 'pageBreak'], 0);
		await userEvent.keyboard('{Backspace}');
		expect(types()).toEqual(['action', 'pageBreak']);
	});

	it('leaves the only line in the script', async () => {
		await renderEditor();
		await userEvent.keyboard('{Backspace}');
		expect(types()).toEqual(['sceneHeading']);
	});

	it('at the start of a line with text, joins it to the line before as usual', async () => {
		await renderEditor();
		script(
			[
				['action', 'One.'],
				['action', 'Two.']
			],
			1,
			0
		);
		await userEvent.keyboard('{Backspace}');
		expect(texts()).toEqual(['One.Two.']);
	});
});

describe('Ctrl + 1–8 (story 2.4)', () => {
	/** Presses Ctrl and a digit, and says whether the browser was stopped from acting on it. */
	async function control(digit: string) {
		let prevented: boolean | undefined;
		const listen = (event: KeyboardEvent) => (prevented = event.defaultPrevented);
		window.addEventListener('keydown', listen);
		await userEvent.keyboard(`{Control>}${digit}{/Control}`);
		window.removeEventListener('keydown', listen);
		return prevented;
	}

	for (const { id, name, digit } of elementShortcuts(feature)) {
		// From an element that isn't this one, keeping the text and the cursor where they were.
		const from = id === 'action' ? 'dialogue' : 'action';
		it(`Ctrl + ${digit} changes the line to ${name}`, async () => {
			await renderEditor();
			script([[from, 'Some words']], 0, 4);
			expect(await control(digit)).toBe(true);
			expect(types()).toEqual([id]);
			expect(texts()).toEqual(['Some words']);
			expect(cursor()).toEqual({ element: 0, type: id, offset: 4 });
		});
	}

	it('changes every line the selection touches, but not a page break', async () => {
		await renderEditor();
		script([['action', 'One.'], 'pageBreak', ['dialogue', 'Two.'], ['action', 'Three.']], 0, 2);
		const view = editor().view;
		const end = view.state.doc.content.size - 3;
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3, end)));
		await control('3');
		expect(types()).toEqual(['character', 'pageBreak', 'character', 'character']);
	});

	// Shift + Down from the start of a line selects it up to the start of the next one, which has
	// none of its text selected (code review).
	it('leaves the next line alone when the selection ends at its start', async () => {
		await renderEditor();
		script(
			[
				['action', 'One.'],
				['dialogue', 'Two.']
			],
			0,
			0
		);
		const view = editor().view;
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 7)));
		await control('3');
		expect(types()).toEqual(['character', 'dialogue']);
		script(
			[
				['action', 'One.'],
				['dialogue', '']
			],
			1
		);
		await control('3');
		expect(types()).toEqual(['action', 'character']);
	});

	it('leaves a selected page break as it is, and still keeps the key from the browser', async () => {
		await renderEditor();
		script([['action', 'End.'], 'pageBreak'], 0);
		const view = editor().view;
		view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 6)));
		expect(await control('1')).toBe(true);
		expect(types()).toEqual(['action', 'pageBreak']);
	});

	it('leaves Ctrl + 9 and Ctrl + 0 to the browser', async () => {
		await renderEditor();
		script([['action', 'Words']], 0);
		expect(await control('9')).toBe(false);
		expect(await control('0')).toBe(false);
		expect(types()).toEqual(['action']);
	});

	it('in a type with fewer elements, a digit past them does nothing, but is still kept', async () => {
		// Scene heading and action, whose rules only lead to each other.
		const small: ScriptType = {
			...feature,
			elements: feature.elements
				.filter((element) => ['sceneHeading', 'action', 'pageBreak'].includes(element.id))
				.map((element) =>
					element.kind === 'text' ? { ...element, keys: { enter: 'action' } } : element
				)
		};
		await renderEditor(small);
		// The description gives only the numbers there are (code review).
		await expect.element(textbox).toHaveAccessibleDescription(/so do Control 1 to 2\. /);
		script([['action', 'Words']], 0);
		expect(await control('5')).toBe(true);
		expect(types()).toEqual(['action']);
		await control('1');
		expect(types()).toEqual(['sceneHeading']);
	});
});

describe('the description, in a type with one element (story 2.4)', () => {
	it('gives only Control 1', async () => {
		const single: ScriptType = {
			...feature,
			start: 'action',
			elements: feature.elements
				.filter((element) => element.id === 'action')
				.map((element) =>
					element.kind === 'text' ? { ...element, keys: { enter: 'action' } } : element
				)
		};
		await renderEditor(single);
		await expect.element(textbox).toHaveAccessibleDescription(/so does Control 1\. /);
	});
});

describe('on a Mac (story 2.4)', () => {
	it('says Command in the help, and ⌘ + 1–8 changes the element', async () => {
		vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
		await renderEditor();
		await expect
			.element(textbox)
			.toHaveAccessibleDescription(
				'Enter and Tab change the element, and so do Command 1 to 8. To leave the script, press Escape, then Tab. Command slash lists the keyboard shortcuts.'
			);
		script([['action', 'Words']], 0);
		await userEvent.keyboard('{Control>}3{/Control}');
		expect(types()).toEqual(['action']);
		await userEvent.keyboard('{Meta>}3{/Meta}');
		expect(types()).toEqual(['character']);
	});
});

describe('changeElement, from the picker (story 2.4)', () => {
	it('changes the line and puts focus back in the script, where the cursor was', async () => {
		const { component } = await render(ScriptEditor, {
			type: feature,
			label: 'Script',
			onelement: () => {}
		});
		await expect.element(textbox).toHaveFocus();
		script([['action', 'Some words']], 0, 4);
		(textbox.element() as HTMLElement).blur();
		component.changeElement('transition');
		expect(types()).toEqual(['transition']);
		await expect.element(textbox).toHaveFocus();
		expect(cursor()).toEqual({ element: 0, type: 'transition', offset: 4 });
	});
});
