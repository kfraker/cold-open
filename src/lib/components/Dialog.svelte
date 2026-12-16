<script lang="ts">
	import type { Snippet } from 'svelte';

	// A box over the page for one small task, such as renaming a project (story 1.7). It's the
	// browser's own modal dialog, so the page behind can't be reached until it closes, Escape closes
	// it, and focus goes back to where it was. It opens and closes with `open`; `onclose` says it
	// closed by itself (Escape). Its contents are drawn only while it's open, so each opening starts
	// fresh, and the element marked `data-autofocus` starts with focus, its text selected. While
	// `busy`, Escape doesn't close it: what it asked for is already on its way (review, PR #53).
	type Props = {
		open: boolean;
		title: string;
		onclose: () => void;
		busy?: boolean;
		children: Snippet;
	};
	let { open, title, onclose, busy = false, children }: Props = $props();

	const id = $props.id();
	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (open && !dialog!.open) {
			dialog!.showModal();
			const start = dialog!.querySelector<HTMLElement>('[data-autofocus]');
			start?.focus();
			if (start instanceof HTMLInputElement) start.select();
		} else if (!open && dialog!.open) dialog!.close();
	});
</script>

<dialog
	bind:this={dialog}
	aria-labelledby="{id}-title"
	aria-busy={busy || undefined}
	oncancel={(event) => {
		if (busy) event.preventDefault();
	}}
	onclose={() => {
		// The browser says so a moment after it closes. If it has opened again since, as a quick
		// Enter, Enter can do, that's old news (found in CI, PR #53).
		if (open && !dialog!.open) onclose();
	}}
>
	{#if open}
		<h2 id="{id}-title">{title}</h2>
		{@render children()}
	{/if}
</dialog>

<style>
	dialog {
		width: min(28rem, calc(100vw - 2rem));
		padding: 1.25rem;
		border: 1px solid var(--border);
		border-top: 3px solid var(--accent);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-drawer);
	}
	dialog::backdrop {
		background: var(--backdrop);
	}
	h2 {
		margin: 0 0 1rem;
		font-size: var(--text-xl);
		line-height: 1.3;
		/* A title can hold a project's, which can be long with nowhere to break (story 1.8). */
		overflow-wrap: anywhere;
	}
</style>
