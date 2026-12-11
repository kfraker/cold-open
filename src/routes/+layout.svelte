<script lang="ts">
	import '#lib/design/base.css';
	import '#lib/design/looks.css';
	import favicon from '#lib/assets/favicon.svg';
	import { setContext } from 'svelte';
	import { PREFERENCES, PreferenceStore } from '#lib/shell/preferences.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	// One per page load, from the cookies the server read. Later changes are made in the browser.
	// svelte-ignore state_referenced_locally
	setContext(PREFERENCES, new PreferenceStore(data.preferences, { account: data.signedIn }));
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{#if data.sandbox}
	<!-- Shown everywhere except the live site, so it's always clear no real scripts are here. The
	     same yellow in every look. -->
	<p class="sandbox-badge" data-testid="sandbox-badge">
		<strong>SANDBOX</strong> <span>Test data only, not real scripts</span>
	</p>
{/if}

{@render children()}

<style>
	.sandbox-badge {
		flex: none;
		margin: 0;
		padding: 0.25rem 1rem;
		background: var(--sandbox);
		color: var(--on-sandbox);
		font-size: var(--text-base);
		line-height: 1.4;
		text-align: center;
	}
	.sandbox-badge strong {
		letter-spacing: 0.08em;
	}
</style>
