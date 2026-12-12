<script lang="ts">
	// A placeholder for the editor (Epic 2), so the project list's cards lead somewhere.
	import { resolve } from '$app/paths';
	import { pageTitle } from '#lib';
	import { scriptTypeName } from '#lib/script-types.ts';
	import AppShell from '#lib/shell/AppShell.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{pageTitle(data.project.title)}</title>
</svelte:head>

<AppShell>
	{#snippet title()}
		<a href={resolve('/')}>Your projects</a>
	{/snippet}

	<div class="placeholder">
		<h1>{data.project.title}</h1>
		<p>
			{scriptTypeName(data.project.scriptType)}{data.role === 'co-writer' ? ', as co-writer' : ''}.
		</p>
		<p>The script editor arrives in a later update.</p>
	</div>
</AppShell>

<style>
	.placeholder {
		max-width: 40rem;
		margin: 0 auto;
	}
	h1 {
		margin: 0 0 0.5rem;
		font-size: 1.75rem;
		line-height: 1.2;
		overflow-wrap: anywhere;
	}
	p {
		margin: 0 0 0.5rem;
		color: var(--muted);
	}
</style>
