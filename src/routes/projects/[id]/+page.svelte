<script lang="ts">
	// A project's page: the script editor (story 2.2). The top bar has the project's title with its
	// menu, which renames it (story 1.7) and, for its owner, deletes it (story 1.8), going back to the
	// list; the save status; and the current element. The details panel shows the element and the
	// project. Saving comes in story 2.6, so until then the status says nothing is saved. The current
	// element is a picker that changes it (story 2.4), as Ctrl or ⌘ + 1–8 do in the script.
	//
	// Leaving with unsaved changes asks first (owner's request, 2026-12-20: one click must never
	// lose work). Within the app, such as "Your projects" or Back, a dialog asks, with Stay focused;
	// closing the tab, reloading or going to another site gets the browser's own warning. After a
	// confirmed Delete it doesn't ask again.
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { pageTitle } from '#lib';
	import { Button, Dialog, Menu } from '#lib/components/index.ts';
	import ElementPicker from '#lib/editor/ElementPicker.svelte';
	import { elementName } from '#lib/editor/element-styles.ts';
	import { isApple } from '#lib/editor/shortcuts.ts';
	import ScriptEditor from '#lib/editor/ScriptEditor.svelte';
	import { scriptType } from '#lib/script-types.ts';
	import AppShell from '#lib/shell/AppShell.svelte';
	import DeleteProject from '../../DeleteProject.svelte';
	import RenameProject from '../../RenameProject.svelte';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();

	// The load only sends a project whose type is known.
	const type = $derived(scriptType(data.project.scriptType)!);
	let element = $state<string>();
	const current = $derived(element === undefined ? undefined : elementName(type, element));

	let editor = $state<ScriptEditor>();
	// Shortcuts are shown as on a Mac once the device is known.
	let apple = $state(false);
	onMount(() => (apple = isApple(navigator.platform)));

	let renaming = $state(false);
	let deleting = $state(false);

	/** Whether the script has changes that would be lost by leaving. Saving comes in story 2.6. */
	let unsaved = $state(false);
	/** Where the writer asked to go, while the dialog asks whether to leave. */
	let leavingTo = $state<{ url: URL; delta?: number; unload: boolean } | null>(null);
	/** The writer chose Leave, so the next navigation goes ahead. */
	let leaving = false;

	beforeNavigate((navigation) => {
		if (leaving || !unsaved) return;
		// Deleted: the project is in Recently deleted, and the writer has already confirmed.
		if (navigation.to?.url.searchParams.has('deleted')) return;
		navigation.cancel();
		// Leaving the app or the tab: cancelling has the browser ask instead.
		if (navigation.type === 'leave' || !navigation.to) return;
		// Back and Forward are undone by cancelling, so Leave goes the same number of steps again.
		const delta = navigation.type === 'popstate' ? navigation.delta : undefined;
		leavingTo = { url: navigation.to.url, delta, unload: navigation.willUnload };
	});

	function leave() {
		const to = leavingTo!;
		leavingTo = null;
		leaving = true;
		// A link that loads a whole new page (another site, or a file) goes as the browser would.
		if (to.unload) location.assign(to.url);
		else if (to.delta) history.go(to.delta);
		// The address the writer was already on their way to, as SvelteKit resolved it. If it
		// can't go after all, the page stays, and asks again next time.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		else goto(to.url).catch(() => (leaving = false));
	}
</script>

<svelte:head>
	<title>{pageTitle(data.project.title)}</title>
</svelte:head>

<AppShell scriptType={type}>
	{#snippet title()}
		<a class="back" href={resolve('/')}>Your projects</a>
		<h1 class="script-title">{data.project.title}</h1>
		<Menu label="Project actions for {data.project.title}">
			<button type="button" onclick={() => (renaming = true)}>Rename</button>
			<!-- Only the owner can delete a project (story 1.8). -->
			{#if data.role === 'owner'}
				<button type="button" class="danger" onclick={() => (deleting = true)}>Delete</button>
			{/if}
		</Menu>
	{/snippet}

	{#snippet tools(drawerOpen)}
		<p class="status" data-testid="save-status">Not saved yet</p>
		<!-- Inert while a drawer is open, as everything behind a drawer is (code review). -->
		<div class="element" inert={drawerOpen}>
			<ElementPicker {type} current={element} {apple} onpick={(id) => editor!.changeElement(id)} />
		</div>
	{/snippet}

	{#snippet details()}
		<div class="details-body">
			<section>
				<h2 class="eyebrow">Element</h2>
				<p class="current" data-testid="details-element">{current ?? ''}</p>
			</section>
			<section>
				<h2 class="eyebrow">Project</h2>
				<p>
					{type.name}{data.role === 'co-writer' ? ', as co-writer' : ''}
				</p>
			</section>
		</div>
	{/snippet}

	<ScriptEditor
		bind:this={editor}
		{type}
		label="Script"
		onelement={(id) => (element = id)}
		onchange={(changed) => (unsaved = changed)}
	/>

	<Dialog
		open={leavingTo !== null}
		title="Leave without saving?"
		onclose={() => (leavingTo = null)}
	>
		<p class="leave-text">Your changes to this script will be lost.</p>
		<div class="leave-actions">
			<Button onclick={() => (leavingTo = null)} data-autofocus>Stay</Button>
			<Button variant="danger" onclick={leave}>Leave</Button>
		</div>
	</Dialog>

	<RenameProject
		project={renaming ? { id: params.id, title: data.project.title } : null}
		action="?/rename"
		ondone={() => (renaming = false)}
	/>
	<DeleteProject
		project={deleting ? { id: params.id, title: data.project.title } : null}
		action="?/delete"
		ondone={() => (deleting = false)}
	/>
</AppShell>

<style>
	.back,
	.status {
		color: var(--muted);
		font-size: var(--text-sm);
		white-space: nowrap;
	}
	.script-title {
		min-width: 0;
		margin: 0;
		overflow: hidden;
		font-size: var(--text-lg);
		font-weight: 650;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* The menu button sits on the title's line, not its text's baseline. */
	.script-title + :global(*) {
		align-self: center;
	}
	.status {
		margin: 0;
	}
	.leave-text {
		margin: 0;
		color: var(--muted);
	}
	.leave-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.75rem;
		margin-top: 1.25rem;
	}
	.details-body section + section {
		margin-top: 1.125rem;
	}
	.details-body h2 {
		margin: 0 0 0.25rem;
	}
	.details-body p {
		margin: 0;
	}
	.current {
		font-size: var(--text-xl);
		font-weight: 600;
	}
	/* Phones: the title takes the room, and the project list is a Back away. The element shows in
	   the details drawer, and the phone toolbar comes in story 2.9. */
	@media (max-width: 49.99rem) {
		.back,
		.element {
			display: none;
		}
	}
</style>
