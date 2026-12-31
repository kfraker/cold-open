<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import Icon, { type IconName } from './Icon.svelte';

	// A button that shows only an icon. `label` is its name for screen readers and voice control,
	// so it's required. While it has `aria-expanded` or `aria-pressed` set to true, it's outlined and
	// in the accent colour: a menu button that's open, or a toggle such as Bold that's active
	// (story 2.11).
	type Props = HTMLButtonAttributes & {
		label: string;
		icon: IconName;
		size?: 'sm' | 'md';
	};
	let { label, icon, size = 'md', type = 'button', class: className, ...rest }: Props = $props();
</script>

<button {type} class={['icon-button', size, className]} aria-label={label} {...rest}>
	<Icon name={icon} />
</button>

<style>
	.icon-button {
		display: grid;
		place-items: center;
		height: 2.5rem;
		border: 1px solid transparent;
		border-radius: var(--radius);
		background: transparent;
		cursor: pointer;
	}
	.md {
		width: 2.5rem;
	}
	.sm {
		width: 2rem;
	}
	.icon-button:hover {
		background: var(--raised);
	}
	.icon-button[aria-expanded='true'],
	.icon-button[aria-pressed='true'] {
		border-color: var(--border);
		color: var(--accent);
	}
	.icon-button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.icon-button:disabled:hover {
		background: transparent;
	}
</style>
