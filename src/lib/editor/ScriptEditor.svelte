<script lang="ts">
	import '@fontsource/courier-prime/400.css';
	import '@fontsource/courier-prime/400-italic.css';
	import '@fontsource/courier-prime/700.css';
	import '@fontsource/courier-prime/700-italic.css';
	import { Editor, type JSONContent } from '@tiptap/core';
	import type { Node as PmNode } from '@tiptap/pm/model';
	import { onMount } from 'svelte';
	import type { ScriptType } from '../script-type-schema.ts';
	import { choose, openList, optionId, type OpenList } from './autocomplete.ts';
	import { elementStyles } from './element-styles.ts';
	import { currentElement, emptyScript, scriptExtensions, setElement } from './script-schema.ts';
	import { elementShortcuts, isApple } from './shortcuts.ts';

	// The script editor (story 2.2): a white page, US Letter, in 12pt Courier Prime, where each
	// paragraph is one element of the script type, shown with its margins, capitals and spacing.
	// It's built in the browser once the page has loaded. Saving comes in story 2.6. Auto-complete
	// (story 2.5) shows its suggestions in a list under the text being completed.
	type Props = {
		/** The project's script type. */
		type: ScriptType;
		/** The editor's name for screen readers. */
		label: string;
		/** Told the id of the element the cursor is in, at the start and whenever it may change. */
		onelement: (id: string) => void;
		/**
		 * Told whether the script differs from the one opened, whenever it may change. Typing and then
		 * deleting it again leaves it as opened.
		 */
		onchange?: (changed: boolean) => void;
		/** The script to open; an empty one if left out. Saved scripts arrive in story 2.6. */
		content?: JSONContent;
	};
	let { type, label, onelement, onchange, content }: Props = $props();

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

	// The list is drawn just after the screen shows what was typed, not with it: drawing both at
	// once made each key in a name wait, 440 ms at the 95th percentile with the CPU 4× slower on a
	// 150-page script, against 160 ms like this (typing benchmark, story 2.5). Only the latest
	// change is drawn, and nothing is once the editor has gone.
	let drawing = 0;
	let waiting: ReturnType<typeof setTimeout> | undefined;
	function stopDrawing() {
		cancelAnimationFrame(drawing);
		clearTimeout(waiting);
	}
	function drawList(editor: Editor) {
		stopDrawing();
		drawing = requestAnimationFrame(() => (waiting = setTimeout(() => showList(editor))));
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
			// It fails only for a badly written font, as this isn't.
			void document.fonts.load(`${face}1em "Courier Prime"`);
		// The script as opened, set once the editor is built, before anything can be typed.
		let opened: PmNode;
		editor = new Editor({
			element: mount!,
			extensions: scriptExtensions(type, listId),
			content: content ?? emptyScript(type),
			autofocus: 'start',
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
			onTransaction: ({ editor, transaction }) => {
				onelement(currentElement(editor.state));
				drawList(editor);
				if (transaction.docChanged) onchange?.(!editor.state.doc.eq(opened));
			}
		});
		opened = editor.state.doc;
		onelement(currentElement(editor.state));

		return () => {
			stopDrawing();
			editor!.destroy();
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
		};
	});
</script>

<p id={help} class="visually-hidden">{helpText}</p>
<p class="visually-hidden" aria-live="polite">{announcement}</p>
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
