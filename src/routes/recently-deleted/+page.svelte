<script lang="ts">
	// Recently deleted (story 1.8): the writer's deleted projects, last deleted first, each with the
	// days left to restore it. Restore brings it back to the project list as it was; a message says
	// so, and focus moves to the heading, since the project's row has gone. Covered by the browser
	// tests (e2e/trash.e2e.ts, flow F08).
	import { tick } from 'svelte';
	import { applyAction, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { pageTitle } from '#lib';
	import { Button } from '#lib/components/index.ts';
	import { scriptTypeName } from '#lib/script-types.ts';
	import { cantRestoreText, daysLeftText, TRASH_DAYS } from '#lib/trash.ts';
	import AppShell from '#lib/shell/AppShell.svelte';
	import type { PageProps, SubmitFunction } from './$types';

	let { data }: PageProps = $props();

	let message = $state('');
	let heading = $state<HTMLElement>();
	// One restore at a time, however slow the connection.
	let restoring = false;
	const restore: SubmitFunction = ({ cancel, formData }) => {
		if (restoring) return cancel();
		restoring = true;
		const chosen = data.projects.find(({ id }) => id === formData.get('id'))!;
		return async ({ result }) => {
			restoring = false;
			// One whose 30 days ran out while the page was open says so, and leaves the list
			// (review, PR #53).
			const said =
				result.type === 'success'
					? `Restored: ${String(result.data?.restored)}`
					: result.type === 'failure'
						? cantRestoreText(chosen.title)
						: undefined;
			if (said === undefined) return applyAction(result);
			// Emptied first, so the same message twice is still read out.
			message = '';
			await tick();
			message = said;
			// Reloaded directly: SvelteKit's own update would move focus to the top of the page.
			await invalidateAll();
			heading!.focus();
		};
	};
</script>

<svelte:head>
	<title>{pageTitle('Recently deleted')}</title>
</svelte:head>

<AppShell>
	{#snippet title()}
		<a href={resolve('/')}>Your projects</a>
	{/snippet}

	<div class="trash">
		<h1 bind:this={heading} tabindex="-1">Recently deleted</h1>
		<p class="about">
			Deleted projects stay here for {TRASH_DAYS} days, then they're removed for good. Restore one to
			bring it back to your projects.
		</p>

		<!-- Always on the page, so screen readers notice when its words change. -->
		<p class="status" role="status">{message}</p>

		{#if data.projects.length}
			<ul>
				{#each data.projects as project (project.id)}
					<li>
						<div class="details">
							<h2>{project.title}</h2>
							<p>
								{scriptTypeName(project.scriptType)} · {daysLeftText(project.daysLeft)}
							</p>
						</div>
						<form method="POST" action="?/restore" use:enhance={restore}>
							<input type="hidden" name="id" value={project.id} />
							<Button type="submit" size="sm" aria-label="Restore {project.title}">Restore</Button>
						</form>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">Nothing here. Projects you delete wait here for {TRASH_DAYS} days.</p>
		{/if}
	</div>
</AppShell>

<style>
	.trash {
		max-width: 40rem;
		margin: 0 auto;
	}
	h1 {
		margin: 0 0 0.5rem;
		font-size: 1.75rem;
		line-height: 1.2;
	}
	h1:focus:not(:focus-visible) {
		outline: none;
	}
	.about,
	.empty {
		margin: 0 0 1.5rem;
		color: var(--muted);
	}
	.status {
		margin: 0 0 1rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border);
		border-left: 3px solid var(--accent);
		border-radius: var(--radius);
		background: var(--surface);
		overflow-wrap: anywhere;
	}
	.status:empty {
		margin: 0;
		padding: 0;
		border: 0;
	}
	ul {
		margin: 0;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		list-style: none;
	}
	li {
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 0.75rem 1rem;
	}
	li + li {
		border-top: 1px solid var(--border);
	}
	.details {
		flex: 1;
		min-width: 0;
	}
	h2 {
		margin: 0;
		font-size: var(--text-lg);
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.details p {
		margin: 0.125rem 0 0;
		color: var(--muted);
		font-size: var(--text-sm);
	}
</style>
