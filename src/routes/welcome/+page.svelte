<script lang="ts">
	// The welcome screen (story 1.3): the first time a writer signs in, they choose a look. Each card
	// is a small scene drawn in that look's own colours. Choosing one turns the whole screen to it at
	// once, as in Settings; "Continue" saves it to the account. The cards are the browser's own radio
	// buttons, so arrow keys move between them and screen readers announce the chosen one.
	import '@fontsource/courier-prime/400.css';
	import '@fontsource/courier-prime/700.css';
	import { pageTitle } from '#lib';
	import { Button } from '#lib/components/index.ts';
	import { DEFAULT_LOOK, LOOKS } from '#lib/design/looks.ts';
	import { getPreferences } from '#lib/shell/preferences.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const preferences = getPreferences();
	// The cards follow the device's theme, or the one chosen on it.
	const theme = $derived(preferences.theme === 'system' ? undefined : preferences.theme);
	let chosen = $state(DEFAULT_LOOK);

	function preview(look: string) {
		chosen = look;
		document.documentElement.dataset.look = look;
	}
</script>

<svelte:head>
	<title>{pageTitle('Welcome')}</title>
</svelte:head>

<main class="workspace">
	<form method="POST" class="welcome">
		<h1>Welcome to Cold Open</h1>
		<fieldset>
			<legend>Choose a look to write in. You can change it any time in Settings.</legend>
			<div class="cards">
				{#each LOOKS as look (look.id)}
					<label class="card">
						<!-- A sample of the look: its workspace, accent and script page. -->
						<span class="scene" data-look={look.id} data-theme={theme} aria-hidden="true">
							<span class="sheet">
								<span class="slug">INT. DINER - NIGHT</span>
								<span class="character">MAYA</span>
								<span class="line">Two coffees.</span>
							</span>
						</span>
						<span class="choice">
							<input
								type="radio"
								name="look"
								value={look.id}
								checked={look.id === chosen}
								onchange={() => preview(look.id)}
							/>
							<span class="name">{look.name}</span>
						</span>
						<span class="summary">{look.summary}</span>
					</label>
				{/each}
			</div>
		</fieldset>
		{#if form?.error}
			<p class="error" role="alert">{form.error}</p>
		{/if}
		<input type="hidden" name="returnTo" value={data.returnTo} />
		<Button type="submit" variant="primary">Continue</Button>
	</form>
</main>

<style>
	.workspace {
		flex: 1;
		padding: 2.5rem 1rem 3rem;
		background: var(--workspace);
		color: var(--text);
	}
	.welcome {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.5rem;
		max-width: 60rem;
		margin: 0 auto;
		text-align: center;
	}
	h1 {
		margin: 0;
		font-size: 1.75rem;
		line-height: 1.2;
	}
	fieldset {
		width: 100%;
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend {
		margin: 0 auto 1.5rem;
		padding: 0;
		color: var(--muted);
		font-size: var(--text-lg);
	}
	/* Four across on a desktop (four, then three), two on a phone. */
	.cards {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 0.75rem;
		text-align: left;
	}
	@media (min-width: 50rem) {
		.cards {
			grid-template-columns: repeat(4, 1fr);
			gap: 1rem;
		}
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.625rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		cursor: pointer;
	}
	.card:hover {
		background: var(--raised);
	}
	.card:has(input:checked) {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.card:has(input:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	/* The look's own workspace, with its accent along the top as in the app's top bar. */
	.scene {
		display: flex;
		justify-content: center;
		padding: 0.875rem 0.75rem 0;
		overflow: hidden;
		border-top: 3px solid var(--accent);
		border-radius: calc(var(--radius) - 2px);
		background: var(--workspace);
	}
	.sheet {
		display: flex;
		flex-direction: column;
		width: 86%;
		min-height: 4.75rem;
		padding: 0.625rem 0.625rem 0.5rem;
		background: var(--page);
		color: var(--ink);
		font-family: var(--font-script);
		font-size: 0.5625rem;
		line-height: 1.4;
		white-space: nowrap;
	}
	.slug {
		font-weight: 700;
	}
	.character {
		margin-top: 0.375rem;
		padding-left: 35%;
	}
	.line {
		padding-left: 15%;
	}
	.choice {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	input {
		margin: 0;
		accent-color: var(--accent);
	}
	.name {
		font-weight: 600;
	}
	.summary {
		color: var(--muted);
		font-size: var(--text-sm);
		line-height: 1.4;
	}
	.error {
		margin: 0;
		font-weight: 700;
	}
</style>
