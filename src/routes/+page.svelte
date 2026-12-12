<script lang="ts">
	// The project list (story 1.5), where a writer lands after signing in: their own projects and
	// those shared with them, last edited first, as cards. With none, a short welcome instead. The
	// app's top bar, without the side panels the editor has.
	import '@fontsource/courier-prime/700.css';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { APP_NAME, pageTitle } from '#lib';
	import { Button } from '#lib/components/index.ts';
	import { fullDate, lastEdited } from '#lib/last-edited.ts';
	import { scriptTypeName } from '#lib/script-types.ts';
	import AppShell from '#lib/shell/AppShell.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The server draws the dates in UTC at its own time. In the browser they move to the writer's
	// time zone, and stay current while the page is open. They keep to the server's clock, which the
	// edit times come from, however far out the device's clock is (found in review, PR #47).
	// svelte-ignore state_referenced_locally
	let now = $state(new Date(data.now));
	let timeZone = $state('UTC');
	onMount(() => {
		const skew = data.now - Date.now();
		const serverNow = () => new Date(Date.now() + skew);
		timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		now = serverNow();
		const tick = setInterval(() => (now = serverNow()), 60_000);
		return () => clearInterval(tick);
	});

	// The full date's tip closes with Escape until the pointer or focus moves to a card again (WCAG
	// 1.4.13; found in review, PR #47).
	let tipDismissed = $state(false);

	const pages = (count: number) => (count === 1 ? '1 page' : `${count} pages`);
</script>

<svelte:head>
	<title>{pageTitle('Your projects')}</title>
</svelte:head>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (tipDismissed = true)} />

<AppShell>
	{#snippet title()}
		<span class="app-name">{APP_NAME}</span>
	{/snippet}
	{#snippet tools(drawerOpen)}
		<form method="POST" action="/sign-out" inert={drawerOpen}>
			<Button type="submit" size="sm">Sign out</Button>
		</form>
	{/snippet}

	<div class="projects">
		<header>
			<div>
				<h1>Your projects</h1>
				<p class="signed-in" data-testid="signed-in-as">
					Signed in as {data.user.name} ({data.user.email}).
				</p>
			</div>
			{#if data.projects.length}
				<a class="new-project" href={resolve('/projects/new')}>New project</a>
			{/if}
		</header>

		{#if data.projects.length}
			<ul class="cards" class:tip-dismissed={tipDismissed}>
				{#each data.projects as project (project.id)}
					<li
						class="card"
						onpointerenter={() => (tipDismissed = false)}
						onfocusin={() => (tipDismissed = false)}
					>
						<!-- A small title page, in the look's colours. -->
						<span class="scene" aria-hidden="true">
							<span class="sheet">{project.title}</span>
						</span>
						<h2>
							<a href={resolve('/projects/[id]', { id: project.id })}>{project.title}</a>
						</h2>
						<p class="facts">
							{scriptTypeName(project.scriptType)} · {pages(project.pageCount)}
						</p>
						<p class="facts edited">
							Edited
							<time datetime={project.updatedAt.toISOString()}
								>{lastEdited(project.updatedAt, now, timeZone)}</time
							><span class="full-date"
								><span class="visually-hidden">,&nbsp;</span>{fullDate(
									project.updatedAt,
									timeZone
								)}</span
							>
						</p>
						{#if project.sharedBy}
							<p class="shared">Shared by {project.sharedBy}</p>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<section class="empty" aria-labelledby="empty-heading">
				<h2 id="empty-heading">Your first script starts here</h2>
				<p>
					You don't have any projects yet. Start one, and it'll be waiting here whenever you come
					back.
				</p>
				<a class="new-project" href={resolve('/projects/new')}>New project</a>
			</section>
		{/if}
	</div>
</AppShell>

<style>
	.app-name {
		font-weight: 700;
	}
	.projects {
		max-width: 72rem;
		margin: 0 auto;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 1.5rem;
	}
	h1 {
		margin: 0;
		font-size: 1.75rem;
		line-height: 1.2;
	}
	.signed-in {
		margin: 0.25rem 0 0;
		color: var(--muted);
		font-size: var(--text-sm);
	}

	/* The main action, drawn like the primary button. */
	.new-project {
		display: inline-block;
		padding: 0.5rem 1rem;
		border: 1px solid var(--accent);
		border-radius: var(--radius);
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
		text-decoration: none;
		white-space: nowrap;
	}
	.new-project:hover {
		text-decoration: underline;
	}

	/* Three or four across on a desktop, two in a medium window, one on a phone. */
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: 1rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	@media (max-width: 34.99rem) {
		.cards {
			grid-template-columns: 1fr;
		}
	}
	.card {
		/* The title's link covers the whole card (below), so a click anywhere opens the project. */
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 0.625rem 0.625rem 0.875rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.card:hover {
		background: var(--raised);
		border-color: var(--accent);
	}
	.card:has(a:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.scene {
		display: flex;
		justify-content: center;
		margin-bottom: 0.5rem;
		padding: 0.875rem 0.75rem 0;
		overflow: hidden;
		border-top: 3px solid var(--accent);
		border-radius: calc(var(--radius) - 2px);
		background: color-mix(in srgb, var(--accent) 12%, var(--workspace));
	}
	.sheet {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 70%;
		height: 5.5rem;
		padding: 0 0.5rem;
		overflow: hidden;
		background: var(--page);
		color: var(--ink);
		font-family: var(--font-script);
		font-size: 0.625rem;
		font-weight: 700;
		text-align: center;
		text-transform: uppercase;
		text-decoration: underline;
	}
	/* On a phone, a row: a small title page beside the details. */
	@media (max-width: 34.99rem) {
		.card {
			display: grid;
			grid-template-columns: 4.5rem 1fr;
			grid-auto-rows: min-content;
			column-gap: 0.75rem;
		}
		.card > :not(.scene) {
			grid-column: 2;
		}
		.scene {
			grid-row: 1 / span 4;
			align-self: start;
			margin: 0;
			padding: 0.5rem 0.375rem 0;
		}
		.sheet {
			width: 100%;
			height: 4.5rem;
			padding: 0 0.25rem;
			font-size: 0.4375rem;
		}
	}
	h2 {
		margin: 0;
		font-size: var(--text-xl);
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	h2 a {
		color: inherit;
		text-decoration: none;
	}
	h2 a::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	h2 a:focus-visible {
		outline: none;
	}
	.facts,
	.shared {
		margin: 0;
		font-size: var(--text-sm);
	}
	.facts {
		color: var(--muted);
	}
	/* The full date and time: read aloud with the rest, and shown as a tip while the card is pointed
	   at or focused. */
	.edited {
		position: relative;
	}
	.visually-hidden,
	.full-date {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.cards:not(.tip-dismissed) .card:hover .full-date,
	.cards:not(.tip-dismissed) .card:has(a:focus-visible) .full-date {
		top: calc(100% + 0.25rem);
		left: 0;
		z-index: 1;
		width: auto;
		height: auto;
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--raised);
		color: var(--text);
		clip-path: none;
		box-shadow: var(--shadow-drawer);
	}
	.shared {
		/* As wide as its words, in the column of a card or the grid of a phone's. */
		align-self: flex-start;
		justify-self: start;
		margin-top: 0.25rem;
		padding: 0.125rem 0.5rem;
		border: 1px solid var(--accent);
		border-radius: var(--radius-pill);
		font-weight: 600;
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
		max-width: 32rem;
		margin: 3rem auto 0;
		padding: 2rem 1.5rem;
		border: 1px solid var(--border);
		border-top: 3px solid var(--accent);
		border-radius: var(--radius);
		background: var(--surface);
		text-align: center;
	}
	.empty h2 {
		font-size: 1.375rem;
	}
	.empty p {
		margin: 0;
		color: var(--muted);
	}
</style>
