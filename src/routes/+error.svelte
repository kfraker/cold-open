<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { pageTitle } from '#lib';

	// Replaces SvelteKit's built-in error page, which has no <title> (WCAG 2.4.2). Placeholder
	// styling; story 1.1 restyles it with the design tokens from 0.10.
	const heading = $derived(page.status === 404 ? 'Page not found' : 'Something went wrong');
</script>

<svelte:head>
	<title>{pageTitle(heading)}</title>
</svelte:head>

<main>
	<h1>{heading}</h1>
	<p>Error {page.status}. <a href={resolve('/')}>Go to the home page</a></p>
</main>

<style>
	/* base.css removes the browser's default body margin, so the page sets its own. */
	main {
		padding: 1.5rem;
	}
</style>
