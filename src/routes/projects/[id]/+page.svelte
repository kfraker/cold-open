<script lang="ts">
	// A placeholder for the editor (Epic 2), so the project list's cards lead somewhere. The project
	// can be renamed from here (story 1.7), and deleted by its owner (story 1.8), which goes back to
	// the list; the editor will offer the same.
	import { tick } from 'svelte';
	import { resolve } from '$app/paths';
	import { pageTitle } from '#lib';
	import { Button } from '#lib/components/index.ts';
	import { scriptTypeName } from '#lib/script-types.ts';
	import AppShell from '#lib/shell/AppShell.svelte';
	import DeleteProject from '../../DeleteProject.svelte';
	import RenameProject from '../../RenameProject.svelte';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();

	// When a dialog closes, focus goes back to the button that opened it. Safari doesn't focus a
	// button that's clicked, so the dialog alone wouldn't know to put it there; this waits for it to
	// close first.
	let renaming = $state(false);
	let deleting = $state(false);
	async function closed(button: string) {
		renaming = deleting = false;
		await tick();
		document.getElementById(button)!.focus();
	}
</script>

<svelte:head>
	<title>{pageTitle(data.project.title)}</title>
</svelte:head>

<AppShell>
	{#snippet title()}
		<a href={resolve('/')}>Your projects</a>
	{/snippet}

	<div class="placeholder">
		<div class="heading">
			<h1>{data.project.title}</h1>
			<div class="buttons">
				<Button id="rename-project" size="sm" onclick={() => (renaming = true)}>Rename</Button>
				{#if data.role === 'owner'}
					<Button id="delete-project" size="sm" onclick={() => (deleting = true)}>Delete</Button>
				{/if}
			</div>
		</div>
		<p>
			{scriptTypeName(data.project.scriptType)}{data.role === 'co-writer' ? ', as co-writer' : ''}.
		</p>
		<p>The script editor arrives in a later update.</p>
	</div>

	<RenameProject
		project={renaming ? { id: params.id, title: data.project.title } : null}
		action="?/rename"
		ondone={() => closed('rename-project')}
	/>
	<DeleteProject
		project={deleting ? { id: params.id, title: data.project.title } : null}
		action="?/delete"
		ondone={() => closed('delete-project')}
	/>
</AppShell>

<style>
	.placeholder {
		max-width: 40rem;
		margin: 0 auto;
	}
	.heading {
		display: flex;
		align-items: flex-start;
		gap: 1rem;
		margin: 0 0 0.5rem;
	}
	.buttons {
		display: flex;
		gap: 0.5rem;
	}
	h1 {
		flex: 1;
		margin: 0;
		font-size: 1.75rem;
		line-height: 1.2;
		overflow-wrap: anywhere;
	}
	p {
		margin: 0 0 0.5rem;
		color: var(--muted);
	}
</style>
