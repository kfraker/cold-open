<script lang="ts">
	// Creating a project (story 1.6): a title and a script type. The form is posted the ordinary way,
	// so it works before the page's scripts load. A blank title comes back with a message beside the
	// field, linked to it so screen readers read it with the field. The types are the browser's own
	// radio buttons, as on the welcome screen, so arrow keys move between them as more arrive.
	import { resolve } from '$app/paths';
	import { pageTitle } from '#lib';
	import { Button } from '#lib/components/index.ts';
	import { TITLE_MAX } from '#lib/project-title.ts';
	import { SCRIPT_TYPES } from '#lib/script-types.ts';
	import AppShell from '#lib/shell/AppShell.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();

	// The type chosen before a refusal stays chosen; the first one otherwise.
	const chosen = $derived(
		SCRIPT_TYPES.find((type) => type.id === form?.scriptType)?.id ?? SCRIPT_TYPES[0].id
	);

	// The cursor starts in the title, ready to type, and is back there when it's refused. When only
	// the type is wrong, it goes to the type instead, where its message is read.
	const focus = (field: HTMLInputElement) => field.focus();
	const typeOnly = $derived(Boolean(form?.errors.scriptType && !form?.errors.title));

	// Once sent, the button is off until the next page, so a double-click or a second tap on a slow
	// connection can't create the project twice (found in review, PR #50). A page brought back by
	// the browser's Back button is a fresh start.
	let sending = $state(false);
</script>

<svelte:window
	onpageshow={(event) => {
		if (event.persisted) sending = false;
	}}
/>

<svelte:head>
	<title>{pageTitle('New project')}</title>
</svelte:head>

<AppShell>
	{#snippet title()}
		<a href={resolve('/')}>Your projects</a>
	{/snippet}

	<form method="POST" class="new-project" onsubmit={() => (sending = true)}>
		<h1>New project</h1>

		<div class="field">
			<label for="title">Title</label>
			<input
				id="title"
				name="title"
				type="text"
				autocomplete="off"
				maxlength={TITLE_MAX}
				value={form?.title ?? ''}
				aria-invalid={form?.errors.title ? true : undefined}
				aria-describedby={form?.errors.title ? 'title-error' : undefined}
				{@attach !typeOnly && focus}
			/>
			{#if form?.errors.title}
				<p id="title-error" class="error">{form.errors.title}</p>
			{/if}
		</div>

		<fieldset>
			<legend>Script type</legend>
			<div class="types">
				{#each SCRIPT_TYPES as type (type.id)}
					<label class="type">
						<input
							type="radio"
							name="scriptType"
							value={type.id}
							checked={type.id === chosen}
							aria-describedby={form?.errors.scriptType ? 'type-error' : undefined}
							{@attach typeOnly && type.id === chosen && focus}
						/>
						<span class="name">{type.name}</span>
						<span class="summary">{type.summary}</span>
					</label>
				{/each}
			</div>
			{#if form?.errors.scriptType}
				<p id="type-error" class="error">{form.errors.scriptType}</p>
			{/if}
		</fieldset>

		<div class="actions">
			<Button type="submit" variant="primary" disabled={sending}>Create project</Button>
			<a class="cancel" href={resolve('/')}>Cancel</a>
		</div>
	</form>
</AppShell>

<style>
	.new-project {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
		max-width: 40rem;
		margin: 0 auto;
	}
	h1 {
		margin: 0;
		font-size: 1.75rem;
		line-height: 1.2;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}
	label[for='title'],
	legend {
		padding: 0;
		font-weight: 600;
	}
	#title {
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: var(--text-lg);
	}
	#title[aria-invalid='true'] {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.error {
		margin: 0;
		font-weight: 700;
	}
	fieldset {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		margin: 0;
		padding: 0;
		border: 0;
	}
	/* Cards side by side on a desktop, one per row on a phone. */
	.types {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: 0.75rem;
	}
	.type {
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: 0.5rem;
		row-gap: 0.25rem;
		align-items: center;
		padding: 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		cursor: pointer;
	}
	.type:hover {
		background: var(--raised);
	}
	.type:has(input:checked) {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.type:has(input:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.type input {
		margin: 0;
		accent-color: var(--accent);
	}
	.name {
		font-weight: 600;
	}
	.summary {
		grid-column: 2;
		color: var(--muted);
		font-size: var(--text-sm);
		line-height: 1.4;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: 1rem;
	}
	.cancel {
		color: var(--text);
	}
</style>
