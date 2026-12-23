<script lang="ts">
	import type { Editor, JSONContent } from '@tiptap/core';
	import { onMount, tick } from 'svelte';
	import { pageTitle } from '#lib';
	import { forgetCopy, keepCopy } from '#lib/editor/device-copy.ts';
	import { Saver, type SavingEditor } from '#lib/editor/saving.ts';
	import ScriptEditor from '#lib/editor/ScriptEditor.svelte';
	import { scriptType } from '#lib/script-types.ts';

	// The typing benchmark's test page (story 0.9): the script editor holding a long sample script.
	// perf/typing.perf.ts types into it and measures each keystroke. Since story 2.3 it's the real
	// editor (ScriptEditor), as on a project's page, including the element shown as it changes.
	// With `?saving=offline` (story 2.6) it also saves as a project's page does, with every save
	// failing as if offline, so each change is kept on the device as it's typed: the costliest case.
	// With `?saving=online` (story 2.7) it saves as a project's page does to a server that takes
	// every save, keeping each change on the device before it's sent, as writers' changes are.
	const feature = scriptType('feature')!;
	let content = $state<JSONContent>();
	let element = $state('');
	let status = $state('Loading the sample script…');
	/** How it saves, if at all. */
	let saving = $state<'offline' | 'online' | ''>('');
	let saveStatus = $state('');
	let saver: Saver | undefined;

	/** Saving, as on a project's page, but never reaching a real server. */
	function ready(editor: SavingEditor) {
		const offline = () => Promise.reject(new TypeError('Offline (typing benchmark)'));
		// A server that takes every save after a moment, as a quick one would.
		let version = 0;
		const server = async (save: { steps: unknown[] }) => {
			await new Promise((done) => setTimeout(done, 20));
			version += save.steps.length;
			return Response.json({ result: 'saved', version });
		};
		saver = new Saver({
			editor,
			clientID: 'bench',
			base: { doc: editor.state.doc, version: 0 },
			send: saving === 'online' ? server : offline,
			fetchLatest: offline,
			online: () => saving === 'online',
			keep: (copy) =>
				copy
					? keepCopy({ ...copy, userId: 'bench', projectId: 'bench' })
					: forgetCopy('bench', 'bench'),
			onstatus: (next) => (saveStatus = next)
		});
	}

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
			const asked = new URLSearchParams(location.search).get('saving');
			saving = asked === 'offline' || asked === 'online' ? asked : '';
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
			saver?.destroy();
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
	{#if saving}
		<p data-testid="bench-saving">Saving: {saveStatus || 'nothing typed yet'}</p>
	{/if}
	{#if content && saving}
		<ScriptEditor
			type={feature}
			label="Sample script"
			script={{ doc: content, version: 0, clientID: 'bench' }}
			onelement={(id) => (element = id)}
			onchange={() => saver?.changed()}
			onready={ready}
		/>
	{:else if content}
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
