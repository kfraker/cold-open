<script lang="ts">
	// A placeholder for the editor (Epic 2), so the project list's cards lead somewhere. The project
	// can be renamed from here (story 1.7); the editor will offer the same.
	import { tick } from 'svelte';
	import { resolve } from '$app/paths';
	import { pageTitle } from '#lib';
	import { Button } from '#lib/components/index.ts';
	import { scriptTypeName } from '#lib/script-types.ts';
	import AppShell from '#lib/shell/AppShell.svelte';
	import RenameProject from '../../RenameProject.svelte';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();

	// When the dialog closes, focus goes back to Rename. Safari doesn't focus a button that's clicked,
	// so the dialog alone wouldn't know to put it there; this waits for it to close first.
	let renaming = $state(false);
	async function renamed() {
		renaming = false;
		await tick();
		document.getElementById('rename-project')!.focus();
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
			<Button id="rename-project" size="sm" onclick={() => (renaming = true)}>Rename</Button>
		</div>
		<p>
			{scriptTypeName(data.project.scriptType)}{data.role === 'co-writer' ? ', as co-writer' : ''}.
		</p>
		<p>The script editor arrives in a later update.</p>
	</div>

	<RenameProject
		project={renaming ? { id: params.id, title: data.project.title } : null}
		action="?/rename"
		ondone={renamed}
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
