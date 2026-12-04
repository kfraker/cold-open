<script lang="ts">
	import { resolve } from '$app/paths';
	import { pageTitle } from '#lib';
	import { MOCKUP_STYLES } from '#lib/design/mockup-styles.ts';
</script>

<svelte:head>
	<title>{pageTitle('Design mockups')}</title>
</svelte:head>

<main>
	<h1>Design mockups</h1>
	<p>
		Seven looks for Cold Open (story 0.10). Typewriter is the default, and writers can choose any of
		them. Each has a light and a dark theme.
	</p>
	<ul>
		{#each MOCKUP_STYLES as style (style.id)}
			<li>
				<a href={resolve('/mockups/[style]', { style: style.id })}>{style.name}</a>: {style.summary}
			</li>
		{/each}
	</ul>
</main>

<style>
	main {
		max-width: 40rem;
		margin: 2rem auto;
		padding: 0 1rem;
		font:
			1rem/1.5 system-ui,
			sans-serif;
	}
	li {
		margin-block: 0.5rem;
	}
</style>
