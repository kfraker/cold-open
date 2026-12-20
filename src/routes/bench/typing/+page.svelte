<script lang="ts">
	import type { Editor, JSONContent } from '@tiptap/core';
	import { onMount, tick } from 'svelte';
	import { pageTitle } from '#lib';
	import ScriptEditor from '#lib/editor/ScriptEditor.svelte';
	import { scriptType } from '#lib/script-types.ts';

	// The typing benchmark's test page (story 0.9): the script editor holding a long sample script.
	// perf/typing.perf.ts types into it and measures each keystroke. Since story 2.3 it's the real
	// editor (ScriptEditor), as on a project's page, including the element shown as it changes.
	const feature = scriptType('feature')!;
	let content = $state<JSONContent>();
	let element = $state('');
	let status = $state('Loading the sample script…');

	/** `?pages=` as a whole number from 1 to 300 (the largest script supported), or 150. */
	function requestedPages(): number {
		const pages = Number(new URLSearchParams(location.search).get('pages'));
		return Number.isInteger(pages) && pages >= 1 && pages <= 300 ? pages : 150;
	}

	onMount(() => {
		let left = false;
		let hide = () => {};
		import('./bench.ts').then(async ({ sampleContent, exposeControls }) => {
			await document.fonts.ready;
			const sample = sampleContent(requestedPages());
			const start = performance.now();
			content = sample.content;
			await tick();
			await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
			const loadMs = performance.now() - start;
			// Left the page while it was loading: nothing to expose.
			if (left) return;
			const textbox = document.querySelector('[role="textbox"]') as HTMLElement & {
				editor: Editor;
			};
			hide = exposeControls(textbox.editor, loadMs);
			status = `${sample.elements} elements, about ${sample.pages} pages, loaded in ${Math.round(loadMs)} ms.`;
		});
		return () => {
			left = true;
			hide();
		};
	});
</script>

<svelte:head>
	<title>{pageTitle('Typing benchmark')}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main>
	<h1>Typing benchmark</h1>
	<p>A test page for the automated typing-speed check. It isn't part of the app.</p>
	<p role="status" data-testid="bench-status">{status}</p>
	<p>Element: {element}</p>
	{#if content}
		<ScriptEditor
			type={feature}
			label="Sample script"
			{content}
			onelement={(id) => (element = id)}
		/>
	{/if}
</main>

<style>
	main {
		padding: 1rem;
		font-family: system-ui, sans-serif;
	}
</style>
