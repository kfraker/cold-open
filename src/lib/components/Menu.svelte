<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon, { type IconName } from './Icon.svelte';
	import IconButton from './IconButton.svelte';

	// A "More" button that shows a short list of actions, such as Rename and Duplicate on a project
	// (story 1.7). The actions are the page's own buttons, drawn by `children`. Like the Settings
	// menu, it opens below its button and closes with Escape, a click elsewhere or tabbing out.
	// Choosing an action closes it and puts focus back on the More button first, so a dialog the
	// action opens returns focus there too when it closes.
	//
	// The element picker (story 2.4) shows its choice on the button: with `button`, the button is
	// that text and a ▾ instead of an icon. An action marked `aria-current="true"` is the one that
	// takes focus when the menu opens. The phone toolbar's picker (story 2.9), at the bottom of the
	// screen, opens its menu above the button instead. Its Bold, Italic and Underline (story 2.11)
	// are a menu of toggles too, so three buttons don't crowd the narrowest phone: closing after
	// each choice, like the element picker, since the writer's own toggle methods focus the script
	// again, which this menu's own focus-out handling would close anyway.
	type Props = {
		/** The button's name for screen readers, such as "More actions for Night Shift". */
		label: string;
		/** The button's icon, if it has no `button` text. */
		icon?: IconName;
		size?: 'sm' | 'md';
		/** What the button shows instead of an icon. */
		button?: Snippet;
		/** Which edge of the button the menu lines up with. */
		align?: 'start' | 'end';
		/** Which side of the button the menu opens on. */
		side?: 'below' | 'above';
		children: Snippet;
	};
	let {
		label,
		icon = 'more',
		size = 'sm',
		button,
		align = 'end',
		side = 'below',
		children
	}: Props = $props();

	const id = $props.id();
	let open = $state(false);
	let root = $state<HTMLElement>();
	const trigger = () => root!.querySelector<HTMLButtonElement>(':scope > button')!;
	const actions = () => [...root!.querySelectorAll<HTMLButtonElement>('.menu button')];

	function show() {
		open = true;
		// Shown at once, so the first action can take focus now.
		root!.querySelector<HTMLElement>('.menu')!.hidden = false;
		const current = actions().find((action) => action.getAttribute('aria-current') === 'true');
		(current ?? actions()[0]!).focus();
	}
	function hide({ returnFocus }: { returnFocus: boolean }) {
		open = false;
		if (returnFocus) trigger().focus();
	}
	function onkeydown(event: KeyboardEvent) {
		if (!open) return;
		if (event.key === 'Escape') hide({ returnFocus: true });
		else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			// Arrow keys move between the actions too, round and round.
			event.preventDefault();
			const list = actions();
			// From the More button, ArrowDown goes to the first and ArrowUp to the last (review, PR #52).
			const at = list.indexOf(document.activeElement as HTMLButtonElement);
			const step = event.key === 'ArrowDown' ? 1 : -1;
			const next = at === -1 ? (step === 1 ? 0 : list.length - 1) : at + step;
			list[(next + list.length) % list.length]!.focus();
		}
	}
	function onfocusout(event: FocusEvent) {
		const next = event.relatedTarget as Node | null;
		if (open && next && !root!.contains(next)) hide({ returnFocus: false });
	}
	function onpointerdown(event: PointerEvent) {
		if (open && !root!.contains(event.target as Node)) hide({ returnFocus: false });
	}
	// Before the action's own click runs.
	function onclickcapture(event: MouseEvent) {
		const action = (event.target as Element).closest('.menu button');
		if (action) hide({ returnFocus: true });
	}
</script>

<svelte:window {onpointerdown} {onkeydown} />

<div class="more" bind:this={root} {onfocusout} {onclickcapture}>
	{#if button}
		<button
			type="button"
			class="text-button"
			aria-label={label}
			aria-expanded={open}
			aria-controls={id}
			onclick={() => (open ? hide({ returnFocus: false }) : show())}
		>
			{@render button()}
			<Icon name="chevron-down" />
		</button>
	{:else}
		<IconButton
			{label}
			{icon}
			{size}
			aria-expanded={open}
			aria-controls={id}
			onclick={() => (open ? hide({ returnFocus: false }) : show())}
		/>
	{/if}
	<!-- Focusable, so a click in the menu keeps focus inside it: Safari doesn't focus a button that's
	     clicked, and would otherwise move focus out, closing the menu before the click lands. -->
	<div class={['menu', align, side]} {id} hidden={!open} tabindex="-1">
		{@render children()}
	</div>
</div>

<style>
	.more {
		position: relative;
	}
	.menu {
		position: absolute;
		top: calc(100% + 0.25rem);
		z-index: 3;
		display: flex;
		flex-direction: column;
		min-width: 10rem;
		padding: 0.375rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--shadow-drawer);
	}
	.menu.above {
		top: auto;
		bottom: calc(100% + 0.25rem);
	}
	.menu.end {
		right: 0;
	}
	.menu.start {
		left: 0;
	}
	.text-button {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		height: 2.5rem;
		padding: 0 0.5rem;
		border: 1px solid transparent;
		border-radius: var(--radius);
		background: transparent;
		color: var(--text);
		font: inherit;
		white-space: nowrap;
		cursor: pointer;
	}
	.text-button:hover {
		background: var(--raised);
	}
	.text-button[aria-expanded='true'] {
		border-color: var(--border);
	}
	.text-button :global(svg) {
		width: 1rem;
		height: 1rem;
	}
	.menu[hidden] {
		display: none;
	}
	.menu:focus:not(:focus-visible) {
		outline: none;
	}
	/* The actions, drawn as rows of the menu whatever buttons the page uses. */
	.menu :global(button) {
		width: 100%;
		padding: 0.5rem 0.625rem;
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.menu :global(button:hover) {
		background: var(--raised);
	}
	/* An action that removes something, such as Delete (story 1.8), in the look's warning red. */
	.menu :global(button.danger) {
		color: var(--danger);
	}
</style>
