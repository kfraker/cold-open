<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	// A text button. Primary is the one main action in a place, filled with the accent; secondary
	// is outlined, and fills with the accent while `pressed` (a toggle, announced as pressed).
	type Props = HTMLButtonAttributes & {
		variant?: 'primary' | 'secondary';
		size?: 'sm' | 'md';
		pressed?: boolean;
		children: Snippet;
	};
	let {
		variant = 'secondary',
		size = 'md',
		pressed,
		type = 'button',
		children,
		class: className,
		...rest
	}: Props = $props();
</script>

<button {type} class={['button', variant, size, className]} aria-pressed={pressed} {...rest}>
	{@render children()}
</button>

<style>
	.button {
		white-space: nowrap;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: transparent;
		cursor: pointer;
	}
	.md {
		padding: 0.5rem 1rem;
	}
	.sm {
		padding: 0.375rem 0.625rem;
		font-size: var(--text-sm);
	}
	.secondary:hover {
		background: var(--raised);
	}
	.primary,
	.secondary[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
	}
	.primary {
		font-weight: 600;
	}
	.button:disabled {
		opacity: 0.4;
		cursor: default;
	}
</style>
