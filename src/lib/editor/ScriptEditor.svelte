<script lang="ts">
	import '@fontsource/courier-prime/400.css';
	import '@fontsource/courier-prime/400-italic.css';
	import '@fontsource/courier-prime/700.css';
	import '@fontsource/courier-prime/700-italic.css';
	import { Editor, type JSONContent } from '@tiptap/core';
	import type { Node as PmNode } from '@tiptap/pm/model';
	import { onMount } from 'svelte';
	import type { ScriptType } from '../script-type-schema.ts';
	import { elementStyles } from './element-styles.ts';
	import { currentElement, emptyScript, scriptExtensions, setElement } from './script-schema.ts';
	import { elementShortcuts, isApple } from './shortcuts.ts';

	// The script editor (story 2.2): a white page, US Letter, in 12pt Courier Prime, where each
	// paragraph is one element of the script type, shown with its margins, capitals and spacing.
	// It's built in the browser once the page has loaded. Saving comes in story 2.6.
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
	const help = $props.id();
	let editor: Editor | undefined;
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
			.command(({ state, dispatch }) => setElement(id)(state, dispatch))
			.run();
	}

	onMount(() => {
		// The elements' styles come from the type, so they're added as a style sheet of their own.
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(elementStyles(type, '.script-text'));
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

		mod = isApple(navigator.platform) ? 'Command' : 'Control';
		// The script as opened, set once the editor is built, before anything can be typed.
		let opened: PmNode;
		editor = new Editor({
			element: mount!,
			extensions: scriptExtensions(type),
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
				if (transaction.docChanged) onchange?.(!editor.state.doc.eq(opened));
			}
		});
		opened = editor.state.doc;
		onelement(currentElement(editor.state));

		return () => {
			editor!.destroy();
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
		};
	});
</script>

<p id={help} class="visually-hidden">{helpText}</p>
<div class="page-frame">
	<div class="page" bind:this={mount} data-testid="script-page"></div>
</div>

<style>
	/* US Letter, 12pt Courier Prime, 6 lines to the inch, as in the mockup (story 0.10). The page is
	   actual size (8.5in is 816 CSS pixels), or smaller if there isn't room. */
	.page-frame {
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
</style>
