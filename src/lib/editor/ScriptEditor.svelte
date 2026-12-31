<script lang="ts">
	import '@fontsource/courier-prime/400.css';
	import '@fontsource/courier-prime/400-italic.css';
	import '@fontsource/courier-prime/700.css';
	import '@fontsource/courier-prime/700-italic.css';
	import { Editor, Extension, type JSONContent } from '@tiptap/core';
	import { TextSelection, type Transaction } from '@tiptap/pm/state';
	import { Step } from '@tiptap/pm/transform';
	import { collab } from 'prosemirror-collab';
	import { onMount } from 'svelte';
	import type { ScriptType } from '../script-type-schema.ts';
	import { choose, openList, optionId, type OpenList } from './autocomplete.ts';
	import { elementName, elementStyles } from './element-styles.ts';
	import { isNewLine, lineOf, type Line } from './lines.ts';
	import {
		currentElement,
		emptyScript,
		markState,
		nextElement,
		scriptExtensions,
		setElement,
		tabTarget,
		type MarkState
	} from './script-schema.ts';
	import type { SavingEditor, Unsent } from './saving.ts';
	import { elementShortcuts, isApple } from './shortcuts.ts';
	import { redo, undo, undoState, UndoRedo, type UndoState } from './undo.ts';

	// The script editor (story 2.2): a white page, US Letter, in 12pt Courier Prime, where each
	// paragraph is one element of the script type, shown with its margins, capitals and spacing.
	// It's built in the browser once the page has loaded. Auto-complete (story 2.5) shows its
	// suggestions in a list under the text being completed. Given a saved script (story 2.6), it
	// keeps track of the changes the server hasn't confirmed, for the page to save (saving.ts).
	// Undo and redo (story 2.8) take back the writer's own changes only (undo.ts). The phone toolbar
	// (story 2.9) is told what its Next button would give, and uses the functions exported here.
	// Screen readers hear the element type on every new line (story 2.10, lines.ts). Bold, italic
	// and underline (story 2.11) toggle on the selection, or the text typed next, with TipTap's own
	// generic command; the top bar and phone toolbar are told which are active, to show as pressed.
	type Props = {
		/** The project's script type. */
		type: ScriptType;
		/** The editor's name for screen readers. */
		label: string;
		/** Told the id of the element the cursor is in, at the start and whenever it may change. */
		onelement: (id: string) => void;
		/** Told whenever the script changes. */
		onchange?: () => void;
		/** A script to open that isn't saved, such as the typing benchmark's; an empty one if left out. */
		content?: JSONContent;
		/**
		 * The saved script to open, at its version, and this editor's id for saving (story 2.6). With
		 * `unsent`, the changes kept on the device are
		 * made again on it, and the cursor goes back to where it was.
		 */
		script?: { doc: JSONContent; version: number; clientID: string; unsent?: Unsent };
		/** Given the editor for saving, once it's built. */
		onready?: (editor: SavingEditor) => void;
		/** Told whether there's anything to undo or redo, at the start and whenever that changes. */
		onundo?: (can: UndoState) => void;
		/** Told the element Tab, or Next, would give, or undefined, whenever that may change. */
		onnext?: (target: string | undefined) => void;
		/** Told which of bold, italic and underline are active, at the start and whenever that changes. */
		onmarks?: (active: MarkState) => void;
	};
	let {
		type,
		label,
		onelement,
		onchange,
		content,
		script,
		onready,
		onundo,
		onnext,
		onmarks
	}: Props = $props();

	let mount = $state<HTMLElement>();
	let frame = $state<HTMLElement>();
	const help = $props.id();
	const listId = `${help}-suggestions`;
	let editor: Editor | undefined;
	/**
	 * The open list of suggestions, where it goes (as its style, so it's always set), and what's
	 * typed of the part of the line it would replace, which is shown in bold.
	 */
	let list = $state<(OpenList & { at: string; typed: string }) | null>(null);
	const announcement = $derived.by(() => {
		const count = list?.options.length ?? 0;
		return count ? `${count} suggestion${count === 1 ? '' : 's'}` : '';
	});
	/**
	 * The element type to say, and how many times one has been said: each is a new piece of text,
	 * so a screen reader says it again on the next line of the same type.
	 */
	let said = $state({ type: '', count: 0 });
	/** The line the cursor is on, once the script has opened: nothing is said as it opens. */
	let line: Line | undefined;
	/** The type to say next, said with the list of suggestions, just after the screen shows the line. */
	let toSay: string | undefined;
	function sayLine(state: Editor['state'], changes: readonly Transaction[]) {
		const next = lineOf(state);
		if (line && isNewLine(line, changes, next)) toSay = elementName(type, next.element);
		line = next;
	}
	function say() {
		if (toSay !== undefined) said = { type: toSay, count: said.count + 1 };
		toSay = undefined;
	}

	// The list is drawn just after the screen shows what was typed, not with it: drawing both at
	// once made each key in a name wait, 440 ms at the 95th percentile with the CPU 4× slower on a
	// 150-page script, against 160 ms like this (typing benchmark, story 2.5). Only the latest
	// change is drawn, and nothing is once the editor has gone. The element type to say waits for it
	// too (story 2.10): said with the key, it held up the cursor enough that a second arrow key
	// 20 ms after the first was lost, where without it one 20 ms later moved as it should.
	let drawing = 0;
	let waiting: ReturnType<typeof setTimeout> | undefined;
	function stopDrawing() {
		cancelAnimationFrame(drawing);
		clearTimeout(waiting);
	}
	function drawList(editor: Editor) {
		stopDrawing();
		drawing = requestAnimationFrame(
			() =>
				(waiting = setTimeout(() => {
					showList(editor);
					say();
				}))
		);
	}

	/** Shows the list of suggestions for the editor's state, under the text it would replace. */
	function showList(editor: Editor) {
		const open = openList(editor.state, type);
		if (!open) {
			list = null;
			return;
		}
		const at = editor.view.coordsAtPos(open.start + open.from);
		const box = frame!.getBoundingClientRect();
		// What's typed, as the suggestions are compared with it, so every suggestion starts with it.
		let typed = editor.state.doc
			.textBetween(open.start + open.from, open.end)
			.replace(/\s+/g, ' ')
			.toUpperCase();
		// An extension is typed after a space, with or without its bracket; its label has the bracket.
		if (open.kind === 'extensions') typed = typed.trim() && `(${typed.trim().replace(/^\(/, '')}`;
		list = { ...open, at: `top: ${at.bottom - box.top}px; --x: ${at.left - box.left}px`, typed };
	}

	// The help line names the keys as the device has them, once it's known, and only the numbers
	// the type has elements for.
	let mod = $state('Control');
	const helpText = $derived.by(() => {
		const count = elementShortcuts(type).length;
		const digits = count > 1 ? `so do ${mod} 1 to ${count}` : `so does ${mod} 1`;
		return (
			`Enter and Tab change the element, and ${digits}. To leave the script, press Escape, ` +
			`then Tab. ${mod} slash lists the keyboard shortcuts.`
		);
	});

	/**
	 * Changes the lines the selection touches to element `id` (story 2.4), and goes back to them.
	 * The page's controls call it once the editor is built.
	 */
	export function changeElement(id: string) {
		editor!
			.chain()
			.focus()
			.command(({ state, dispatch }) => setElement(type, id)(state, dispatch))
			.run();
	}

	/** Undoes the writer's last change, or redoes the last undone, and goes back to the script. */
	export function undoChange() {
		undo(editor!.state, editor!.view.dispatch);
		editor!.view.focus();
	}
	export function redoChange() {
		redo(editor!.state, editor!.view.dispatch);
		editor!.view.focus();
	}

	/** Does what Tab does, for the phone toolbar's Next button, and goes back to the script. */
	export function nextLine() {
		nextElement(type)(editor!.state, editor!.view.dispatch);
		editor!.view.focus();
	}

	/**
	 * Toggles bold, italic or underline on the selection, or the text typed next, and goes back to
	 * the script. The top bar's and phone toolbar's buttons call this (story 2.11).
	 */
	function toggle(name: 'bold' | 'italic' | 'underline') {
		editor!.chain().focus().toggleMark(name).run();
	}
	export function toggleBold() {
		toggle('bold');
	}
	export function toggleItalic() {
		toggle('italic');
	}
	export function toggleUnderline() {
		toggle('underline');
	}

	/**
	 * Brings the cursor back into view while the writer is typing, as the room for the script
	 * shrinks: when the on-screen keyboard opens (story 2.9).
	 */
	export function showCursor() {
		if (editor?.view.hasFocus()) editor.view.dispatch(editor.state.tr.scrollIntoView());
	}

	/**
	 * Makes the changes kept on the device again, as unsent changes, and puts the cursor back where
	 * it was, in view. They were made on this very script, so they apply.
	 */
	function restore(editor: Editor, unsent: Unsent, focus: boolean) {
		const tr = editor.state.tr;
		for (const json of unsent.steps) tr.step(Step.fromJSON(editor.schema, json));
		const size = tr.doc.content.size;
		const at = (pos: number) => tr.doc.resolve(Math.min(Math.max(pos, 0), size));
		tr.setSelection(TextSelection.between(at(unsent.selection.anchor), at(unsent.selection.head)));
		// Not undone: the history starts as the script opens, as it does on any other device.
		editor.view.dispatch(tr.setMeta('addToHistory', false));
		// Focused with the cursor where it is, in view.
		if (focus) editor.commands.focus(null);
	}

	let can: UndoState | undefined;
	function tellUndo(editor: Editor) {
		const next = undoState(editor.state);
		if (can?.undo === next.undo && can.redo === next.redo) return;
		can = next;
		onundo?.(next);
	}

	let marks: MarkState | undefined;
	function tellMarks(editor: Editor) {
		const next = markState(editor);
		if (
			marks?.bold === next.bold &&
			marks.italic === next.italic &&
			marks.underline === next.underline
		)
			return;
		marks = next;
		onmarks?.(next);
	}

	onMount(() => {
		// The elements' styles come from the type, so they're added as a style sheet of their own.
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(elementStyles(type, '.script-text'));
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

		mod = isApple(navigator.platform) ? 'Command' : 'Control';
		// All four faces load now, while the script opens, not when first used: a face that arrives
		// later reflows the whole script. The first bold suggestion did, mid-name (344 ms on a
		// 150-page script with the CPU 4× slower, typing benchmark, story 2.5).
		for (const face of ['', 'italic ', 'bold ', 'italic bold '])
			// It fails if the connection drops while the script opens (story 2.7): the face then loads
			// when it's first used, once the connection is back. That was an unhandled error.
			document.fonts.load(`${face}1em "Courier Prime"`).catch(() => {});
		// Saving keeps track of the changes the server hasn't confirmed (prosemirror-collab).
		const saving = script
			? [
					Extension.create({
						name: 'saving',
						addProseMirrorPlugins: () => [
							collab({ version: script.version, clientID: script.clientID })
						]
					})
				]
			: [];
		// The script takes the cursor as it opens, unless the writer has already put it somewhere,
		// such as a menu opened while the script was still opening (found in a full run, story 2.6).
		const free = () => !document.activeElement || document.activeElement === document.body;
		editor = new Editor({
			element: mount!,
			extensions: [...scriptExtensions(type, listId), UndoRedo, ...saving],
			content: script?.doc ?? content ?? emptyScript(type),
			// At the start, where a new editor's selection is, or where the cursor was in the changes
			// kept on the device (restore()). Not TipTap's own autofocus: it focuses a moment after
			// the editor is built, even if the writer has tapped a menu since (found in CI, iPhone 14).
			autofocus: false,
			onCreate: ({ editor }) => {
				if (!script?.unsent && free()) editor.view.focus();
			},
			editorProps: {
				attributes: {
					class: 'script-text',
					role: 'textbox',
					'aria-multiline': 'true',
					'aria-label': label,
					'aria-describedby': help,
					// The browser's own spell check, in the browser's language.
					spellcheck: 'true'
				}
			},
			onTransaction: ({ editor, transaction, appendedTransactions }) => {
				onelement(currentElement(editor.state));
				sayLine(editor.state, [transaction, ...appendedTransactions]);
				onnext?.(tabTarget(type, editor.state));
				drawList(editor);
				if (transaction.docChanged) onchange?.();
				tellUndo(editor);
				tellMarks(editor);
			}
		});
		if (script?.unsent) restore(editor, script.unsent, free());
		line = lineOf(editor.state);
		onelement(currentElement(editor.state));
		onnext?.(tabTarget(type, editor.state));
		tellUndo(editor);
		tellMarks(editor);
		const built = editor;
		onready?.({
			get state() {
				return built.state;
			},
			dispatch: (tr) => built.view.dispatch(tr)
		});

		return () => {
			stopDrawing();
			editor!.destroy();
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
		};
	});
</script>

<p id={help} class="visually-hidden">{helpText}</p>
<p class="visually-hidden" aria-live="polite">{announcement}</p>
<p class="visually-hidden" aria-live="polite" data-testid="line-type">
	{#key said.count}<span>{said.type}</span>{/key}
</p>
<div class="page-frame" bind:this={frame}>
	<div class="page" bind:this={mount} data-testid="script-page"></div>
	{#if list}
		<!-- The suggestions are reached from the script's textbox, which keeps the focus and points to
		     the active one (aria-activedescendant), so they need no keys of their own. Pressing on one
		     leaves the focus in the script. -->
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<ul
			id={listId}
			class="suggestions"
			role="listbox"
			aria-label="Suggestions"
			style={list.at}
			onmousedown={(event) => event.preventDefault()}
		>
			{#each list.options as option, index (option.label)}
				{@const bold = list.typed.length}
				<li
					id={optionId(listId, index)}
					role="option"
					aria-selected={index === list.active}
					onclick={() => choose(editor!.view, openList(editor!.state, type)!, index)}
				>
					<strong>{option.label.slice(0, bold)}</strong>{option.label.slice(bold)}
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	/* US Letter, 12pt Courier Prime, 6 lines to the inch, as in the mockup (story 0.10). The page is
	   actual size (8.5in is 816 CSS pixels), or smaller if there isn't room. */
	.page-frame {
		position: relative;
		container-type: inline-size;
		width: min(100%, 816px);
		margin: 0 auto;
	}
	.page {
		/* 1in is 100cqi / 8.5; a 12pt line is a sixth of that. */
		--in: calc(100cqi / 8.5);
		--line: calc(var(--in) / 6);
		min-height: calc(var(--in) * 11);
		background: var(--page);
		color: var(--ink);
		box-shadow: var(--shadow-page);
		font-family: var(--font-script);
		font-size: var(--line);
		line-height: var(--line);
	}
	.page :global(.script-text) {
		min-height: calc(var(--in) * 11);
		padding: var(--in) var(--in) var(--in) calc(var(--in) * 1.5);
		box-sizing: border-box;
		outline: none;
	}
	.page:focus-within {
		box-shadow:
			var(--shadow-page),
			0 0 0 2px var(--focus);
	}
	.page :global(.page-break) {
		height: 0;
		border: none;
		border-top: 2px dashed var(--page-muted);
	}
	.page :global(.page-break.ProseMirror-selectednode) {
		border-top-color: var(--focus);
	}
	/* A character's extension (story 2.5), stored apart from the name and shown after it. */
	.page :global([data-extension]::after) {
		content: ' (' attr(data-extension) ')';
	}
	/* Under the text it completes, or further left if it would run off the page. */
	.suggestions {
		position: absolute;
		left: max(0px, min(var(--x), 100% - 16rem));
		z-index: 2;
		min-width: 8rem;
		max-width: 16rem;
		margin: 0.25rem 0 0;
		padding: 0.25rem;
		list-style: none;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-drawer);
		font-family: var(--font-script);
	}
	.suggestions li {
		overflow: hidden;
		padding: 0.375rem 0.5rem;
		border-radius: var(--radius);
		white-space: nowrap;
		text-overflow: ellipsis;
		cursor: pointer;
	}
	.suggestions li:hover,
	.suggestions li[aria-selected='true'] {
		background: var(--raised);
	}
	.suggestions li[aria-selected='true'] {
		outline: 2px solid var(--focus);
		outline-offset: -2px;
	}
</style>
