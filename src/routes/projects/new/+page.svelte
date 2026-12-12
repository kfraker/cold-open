<script lang="ts">
	// A placeholder until creating a project (story 1.6), so "New project" leads somewhere.
	import { resolve } from '$app/paths';
	import { pageTitle } from '#lib';
	import AppShell from '#lib/shell/AppShell.svelte';
</script>

<svelte:head>
	<title>{pageTitle('New project')}</title>
</svelte:head>

<AppShell>
	{#snippet title()}
		<a href={resolve('/')}>Your projects</a>
	{/snippet}

	<div class="placeholder">
		<h1>New project</h1>
		<p>Creating projects arrives in the next update.</p>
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
	}
	p {
		margin: 0;
		color: var(--muted);
	}
</style>
