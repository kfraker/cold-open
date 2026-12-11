<script lang="ts">
	// The sign-in page (story 1.2), laid out as a screenplay title page: the title a third of the
	// way down and the sign-in button at the foot, both centred on the page. A printed page's wider
	// binding margin is left out, as on screen it only made the page look off-centre. The page is
	// in the writer's look and theme, like every page.
	import '@fontsource/courier-prime/400.css';
	import '@fontsource/courier-prime/700.css';
	import { APP_NAME, pageTitle } from '#lib';
	import { GoogleButton } from '#lib/components/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{pageTitle('Sign in')}</title>
</svelte:head>

<main class="workspace">
	<article class="title-page" aria-labelledby="title">
		<header class="title-block">
			<h1 id="title">{APP_NAME}</h1>
			<p>A script-writing app</p>
		</header>

		<form method="POST" class="contact-block">
			{#if data.error}
				<p class="error" role="alert">{data.error}</p>
			{/if}
			<GoogleButton />
		</form>
	</article>
</main>

<style>
	.workspace {
		display: grid;
		flex: 1;
		place-items: center;
		padding: 2rem 1rem;
		background: var(--workspace);
	}

	/* A US Letter page (8.5 × 11 inches), as wide as fits up to about a printed page's width. */
	/* The margins are shares of the page's width. A percentage alone would be a share of the
	   whole window's, so on a wide screen the margins outgrew the page; here `100%` is the same
	   window width in both, and `min` makes it the page's. */
	.title-page {
		--sheet: min(100%, 34rem);
		display: flex;
		flex-direction: column;
		width: var(--sheet);
		aspect-ratio: 8.5 / 11;
		padding: calc(var(--sheet) * 0.12) calc(var(--sheet) * 0.125) calc(var(--sheet) * 0.1);
		background: var(--page);
		box-shadow: var(--shadow-page);
		color: var(--ink);
		font-family: var(--font-script);
		font-size: 1rem;
		line-height: 1.5;
	}

	.title-block {
		margin-top: 22%;
		text-align: center;
	}
	h1 {
		margin: 0 0 1.5em;
		font-size: inherit;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-decoration: underline;
		text-transform: uppercase;
	}
	.title-block p {
		margin: 0;
	}

	.contact-block {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1rem;
		text-align: center;
		margin-top: auto;
	}
	/* The look's focus colour is chosen for the workspace and panels; on the page, ink shows. */
	.title-page :global(:focus-visible) {
		outline-color: var(--ink);
	}
	.error {
		margin: 0;
		font-weight: 700;
	}
</style>
