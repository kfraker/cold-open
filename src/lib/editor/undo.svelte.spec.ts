import type { Editor } from '@tiptap/core';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { receiveTransaction, sendableSteps } from 'prosemirror-collab';
import type { ComponentProps } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { scriptType } from '../script-types.ts';
import ScriptEditor from './ScriptEditor.svelte';
import { isApple } from './shortcuts.ts';
import { UNDO_PAUSE, type UndoState } from './undo.ts';

// Undo and redo in the script editor (story 2.8), with real keys: what one undo takes back, the
// writer's own changes only, and what the top bar is told.

const feature = scriptType('feature')!;
const textbox = page.getByRole('textbox', { name: 'Script' });
const editor = () => (textbox.element() as HTMLElement & { editor: Editor }).editor;
/** Each line as `type: text`. */
const lines = () =>
	editor().state.doc.children.map((node) => `${node.attrs.type}: ${node.textContent}`);

const mod = () => (isApple(navigator.platform) ? 'Meta' : 'Control');
const press = (keys: string) => userEvent.keyboard(keys);
const undo = () => press(`{${mod()}>}z{/${mod()}}`);
const redo = () => press(`{${mod()}>}{Shift>}z{/Shift}{/${mod()}}`);
const redoY = () => press(`{${mod()}>}y{/${mod()}}`);
/** A pause in typing long enough to start a new undo step. */
const pause = () => new Promise((done) => setTimeout(done, UNDO_PAUSE + 100));

const saved = {
	type: 'doc',
	content: [
		{ type: 'element', attrs: { type: 'action' }, content: [{ type: 'text', text: 'Rain.' }] }
	]
};

async function renderEditor(script?: ComponentProps<typeof ScriptEditor>['script']) {
	const onundo = vi.fn<(can: UndoState) => void>();
	const { component } = await render(ScriptEditor, {
		type: feature,
		label: 'Script',
		onelement: () => {},
		script,
		onundo
	});
	await expect.element(textbox).toBeVisible();
	return { onundo, component };
}

/** Puts the cursor at the end of the script. */
function toEnd() {
	const { state, view } = editor();
	view.dispatch(state.tr.setSelection(TextSelection.atEnd(state.doc)));
}

/** Pastes text as the browser would. */
function pasteText(text: string) {
	const clipboardData = new DataTransfer();
	clipboardData.setData('text/plain', text);
	textbox
		.element()
		.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
}

describe('undo and redo', () => {
	it('undoes a burst of typing in one step, and redoes it, by either redo key', async () => {
		await renderEditor();
		await press('int. lighthouse');
		await pause();
		await press(' - night');
		expect(lines()).toEqual(['sceneHeading: int. lighthouse - night']);
		await undo();
		expect(lines()).toEqual(['sceneHeading: int. lighthouse']);
		await undo();
		expect(lines()).toEqual(['sceneHeading: ']);
		await redo();
		expect(lines()).toEqual(['sceneHeading: int. lighthouse']);
		await redoY();
		expect(lines()).toEqual(['sceneHeading: int. lighthouse - night']);
	});

	it('undoes a new line, an element change and a paste each on their own', async () => {
		await renderEditor();
		// All at once, with no pause: only the typing between them goes together.
		await press('int. lighthouse{Enter}Waves');
		await press(`{${mod()}>}3{/${mod()}}`);
		pasteText(' crash');
		await press('!');
		expect(lines()).toEqual(['sceneHeading: int. lighthouse', 'character: Waves crash!']);
		await undo();
		expect(lines()).toEqual(['sceneHeading: int. lighthouse', 'character: Waves crash']);
		await undo();
		expect(lines()).toEqual(['sceneHeading: int. lighthouse', 'character: Waves']);
		await undo();
		expect(lines()).toEqual(['sceneHeading: int. lighthouse', 'action: Waves']);
		await undo();
		expect(lines()).toEqual(['sceneHeading: int. lighthouse', 'action: ']);
		await undo();
		expect(lines()).toEqual(['sceneHeading: int. lighthouse']);
		await undo();
		expect(lines()).toEqual(['sceneHeading: ']);
	});

	it('undoes a chosen suggestion back to what was typed, without opening the list again', async () => {
		const cast = {
			type: 'doc',
			content: [
				['character', 'MARCUS'],
				['dialogue', 'Hi.'],
				['character', '']
			].map(([type, text]) => ({
				type: 'element',
				attrs: { type },
				content: text ? [{ type: 'text', text }] : []
			}))
		};
		await renderEditor({ doc: cast, version: 0, clientID: 'mine' });
		toEnd();
		await press('MA');
		const listbox = page.getByRole('listbox', { name: 'Suggestions' });
		await expect.element(listbox).toBeVisible();
		await press('{Enter}');
		expect(lines().at(-1)).toBe('character: MARCUS');
		await undo();
		expect(lines().at(-1)).toBe('character: MA');
		await new Promise((done) => setTimeout(done, 100));
		await expect.element(listbox).not.toBeInTheDocument();
	});

	it('undoes only the writer’s own changes, not those from elsewhere', async () => {
		await renderEditor({ doc: saved, version: 0, clientID: 'mine' });
		toEnd();
		await press(' Thunder.');
		// Someone else's change, built on the saved script, arrives: a scene heading at the top.
		const base = EditorState.create({ doc: editor().schema.nodeFromJSON(saved) });
		const theirs = base.tr.insert(
			0,
			editor().schema.nodes.element!.create(
				{ type: 'sceneHeading' },
				editor().schema.text('EXT. CLIFF - DAY')
			)
		);
		editor().view.dispatch(receiveTransaction(editor().state, theirs.steps, ['theirs']));
		expect(lines()).toEqual(['sceneHeading: EXT. CLIFF - DAY', 'action: Rain. Thunder.']);
		await undo();
		expect(lines()).toEqual(['sceneHeading: EXT. CLIFF - DAY', 'action: Rain.']);
		// Nothing more of the writer's to undo: theirs stays.
		await undo();
		expect(lines()).toEqual(['sceneHeading: EXT. CLIFF - DAY', 'action: Rain.']);
	});

	// Spike 2.S: undo can take out words typed elsewhere inside the writer's own (6 of 20 kept
	// there). Which depends on how the writer's change was made: one letter at a time, words typed
	// between the letters stay; in one piece, such as a paste, words typed inside it go with it.
	/** The server confirms the writer's changes, then someone else types `text` at `at`. */
	function typedInsideElsewhere(text: string, at: number) {
		const mine = sendableSteps(editor().state)!;
		const confirmed = mine.steps.map(() => 'mine');
		editor().view.dispatch(receiveTransaction(editor().state, mine.steps, confirmed));
		const theirs = editor().state.tr.insertText(text, at);
		editor().view.dispatch(receiveTransaction(editor().state, theirs.steps, ['theirs']));
	}

	it('keeps words typed elsewhere between letters the writer typed, as it undoes them', async () => {
		await renderEditor({ doc: saved, version: 0, clientID: 'mine' });
		toEnd();
		await press(' Cold night.');
		typedInsideElsewhere(' dark', 'Rain. Cold'.length + 1);
		expect(lines()).toEqual(['action: Rain. Cold dark night.']);
		await undo();
		expect(lines()).toEqual(['action: Rain. dark']);
	});

	it('takes out words typed elsewhere inside a paste it undoes', async () => {
		await renderEditor({ doc: saved, version: 0, clientID: 'mine' });
		toEnd();
		pasteText(' Cold night.');
		typedInsideElsewhere(' dark', 'Rain. Cold'.length + 1);
		expect(lines()).toEqual(['action: Rain. Cold dark night.']);
		await undo();
		expect(lines()).toEqual(['action: Rain.']);
	});

	it('doesn’t undo the changes it opened with from the device', async () => {
		const { onundo } = await renderEditor({
			doc: saved,
			version: 0,
			clientID: 'mine',
			unsent: {
				doc: JSON.stringify(saved),
				version: 0,
				clientID: 'mine',
				steps: [
					{
						stepType: 'replace',
						from: 6,
						to: 6,
						slice: { content: [{ type: 'text', text: ' Wind.' }] }
					}
				],
				selection: { anchor: 12, head: 12 }
			}
		});
		expect(lines()).toEqual(['action: Rain. Wind.']);
		expect(onundo).toHaveBeenLastCalledWith({ undo: false, redo: false });
		await undo();
		expect(lines()).toEqual(['action: Rain. Wind.']);
	});

	it('undoes and redoes for the top bar’s buttons, and goes back to the script', async () => {
		const { component } = await renderEditor();
		await press('Rain.');
		const button = document.createElement('button');
		document.body.append(button);
		try {
			button.focus();
			component.undoChange();
			expect(lines()).toEqual(['sceneHeading: ']);
			expect(document.activeElement).toBe(textbox.element());
			button.focus();
			component.redoChange();
			expect(lines()).toEqual(['sceneHeading: Rain.']);
			expect(document.activeElement).toBe(textbox.element());
		} finally {
			button.remove();
		}
	});

	it('tells the top bar when there is something to undo or redo, only when that changes', async () => {
		const { onundo } = await renderEditor();
		expect(onundo.mock.calls).toEqual([[{ undo: false, redo: false }]]);
		await press('abc');
		expect(onundo.mock.calls).toEqual([
			[{ undo: false, redo: false }],
			[{ undo: true, redo: false }]
		]);
		await undo();
		expect(onundo).toHaveBeenLastCalledWith({ undo: false, redo: true });
	});
});
