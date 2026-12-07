<script lang="ts" generics="T extends string">
	// A row of buttons where one is chosen, announced as pressed. Tabs share the row equally and
	// mark the chosen one with an accent underline; pills sit side by side and fill with the accent.
	type Props = {
		/** The group's name for screen readers. */
		label: string;
		options: readonly T[];
		value: T;
		variant?: 'tabs' | 'pills';
	};
	let { label, options, value = $bindable(), variant = 'tabs' }: Props = $props();
</script>

<div class={['toggle-group', variant]} role="group" aria-label={label}>
	{#each options as option (option)}
		<button type="button" aria-pressed={value === option} onclick={() => (value = option)}
			>{option}</button
		>
	{/each}
</div>

<style>
	.toggle-group {
		display: flex;
		gap: 0.375rem;
	}
	button {
		cursor: pointer;
	}
	.tabs {
		gap: 0.25rem;
	}
	.tabs button {
		flex: 1;
		padding: 0.375rem;
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		color: var(--muted);
	}
	.tabs button[aria-pressed='true'] {
		background: var(--raised);
		box-shadow: inset 0 -2px 0 var(--accent);
		color: var(--text);
	}
	.pills button {
		flex: none;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-pill);
		background: var(--raised);
		font-size: var(--text-sm);
	}
	.pills button[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
	}
</style>
