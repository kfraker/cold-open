<script lang="ts">
	// Where a writer lands after signing in. A placeholder until the project list (story 1.5).
	import { pageTitle } from '#lib';
	import { Button } from '#lib/components/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{pageTitle('Your projects')}</title>
</svelte:head>

<main>
	<h1>Your projects</h1>
	<p data-testid="signed-in-as">Signed in as {data.user.name} ({data.user.email}).</p>
	<p>Your project list arrives in a later update.</p>
	<form method="POST" action="/sign-out">
		<Button type="submit">Sign out</Button>
	</form>
</main>

<style>
	/* base.css removes the browser's default body margin, so the page sets its own. */
	main {
		padding: 1.5rem;
	}
</style>
