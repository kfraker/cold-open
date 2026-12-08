<script lang="ts">
	import { tick } from 'svelte';
	import IconButton from '../components/IconButton.svelte';
	import { LOOKS } from '../design/looks.ts';
	import type { ThemeChoice } from '../preferences.ts';

	// The top bar's Settings menu: the writer's look and theme. Each is a group of the browser's own
	// radio buttons, so arrow keys move between the choices and screen readers announce the chosen
	// one. A choice applies as soon as it's made, so arrowing through the looks previews each one.
	type Props = {
		look: string;
		theme: ThemeChoice;
		onlook: (look: string) => void;
		ontheme: (theme: ThemeChoice) => void;
	};
	let { look, theme, onlook, ontheme }: Props = $props();

	const THEMES: { id: ThemeChoice; name: string }[] = [
		{ id: 'system', name: 'System' },
		{ id: 'light', name: 'Light' },
		{ id: 'dark', name: 'Dark' }
	];

	const id = $props.id();
	let open = $state(false);
	let root = $state<HTMLElement>();

	async function show() {
		open = true;
		await tick();
		root!.querySelector<HTMLInputElement>('input:checked')!.focus();
	}
	function hide({ returnFocus }: { returnFocus: boolean }) {
		open = false;
		if (returnFocus) root!.querySelector('button')!.focus();
	}
	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && open) hide({ returnFocus: true });
	}
	// Tabbing out of the menu closes it. Focus going nowhere (a click on the page, Safari clicking a
	// button, or switching windows) leaves that to the click handler below.
	function onfocusout(event: FocusEvent) {
		const next = event.relatedTarget as Node | null;
		if (open && next && !root!.contains(next)) hide({ returnFocus: false });
	}
	function onpointerdown(event: PointerEvent) {
		if (open && !root!.contains(event.target as Node)) hide({ returnFocus: false });
	}
</script>

<svelte:window {onpointerdown} {onkeydown} />

<div class="settings" bind:this={root} {onfocusout}>
	<IconButton
		label="Settings"
		icon="settings"
		aria-expanded={open}
		aria-controls={id}
		onclick={() => (open ? hide({ returnFocus: false }) : show())}
	/>
	<!-- Focusable, so a click on the menu's background keeps focus inside it. -->
	<div class="menu" {id} hidden={!open} tabindex="-1">
		<fieldset>
			<legend class="eyebrow">Look</legend>
			{#each LOOKS as option (option.id)}
				<label class="option">
					<input
						type="radio"
						name="{id}-look"
						value={option.id}
						checked={option.id === look}
						onchange={() => onlook(option.id)}
					/>
					<span class="name">{option.name}</span>
					<!-- The look's own colours, in the theme in use. -->
					<span
						class="swatches"
						data-look={option.id}
						data-theme={theme === 'system' ? undefined : theme}
						aria-hidden="true"
					>
						<span class="swatch workspace"></span>
						<span class="swatch page"></span>
						<span class="swatch accent"></span>
					</span>
				</label>
			{/each}
		</fieldset>
		<fieldset class="themes">
			<legend class="eyebrow">Theme</legend>
			{#each THEMES as option (option.id)}
				<label class="option">
					<input
						type="radio"
						name="{id}-theme"
						value={option.id}
						checked={option.id === theme}
						onchange={() => ontheme(option.id)}
					/>
					<span>{option.name}</span>
				</label>
			{/each}
		</fieldset>
	</div>
</div>

<style>
	.settings {
		position: relative;
	}
	.menu {
		position: absolute;
		top: calc(100% + 0.375rem);
		right: 0;
		z-index: 3;
		width: min(17rem, calc(100vw - 1.5rem));
		max-height: calc(100dvh - 5rem);
		overflow-y: auto;
		padding: 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--shadow-drawer);
	}
	.menu[hidden] {
		display: none;
	}
	/* On a phone, buttons to the right of Settings would push the menu off the left edge, so it
	   lines up with the right edge of the nearest positioned box instead: AppShell's top bar. */
	@media (max-width: 49.99rem) {
		.settings {
			position: static;
		}
		.menu {
			right: 0.75rem;
		}
	}
	.menu:focus:not(:focus-visible) {
		outline: none;
	}
	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend {
		margin-bottom: 0.25rem;
		padding: 0 0.5rem;
	}
	.themes {
		display: flex;
		flex-wrap: wrap;
		margin-top: 0.75rem;
	}
	.themes legend {
		width: 100%;
	}
	.option {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		padding: 0.375rem 0.5rem;
		border-radius: var(--radius);
		cursor: pointer;
	}
	.option:hover {
		background: var(--raised);
	}
	input {
		margin: 0;
		accent-color: var(--accent);
	}
	.name {
		flex: 1;
	}
	.swatches {
		display: flex;
		gap: 0.25rem;
	}
	.swatch {
		width: 0.875rem;
		height: 0.875rem;
		border-radius: 50%;
		box-shadow: 0 0 0 1px var(--border);
	}
	.workspace {
		background: var(--workspace);
	}
	.page {
		background: var(--page);
	}
	.accent {
		background: var(--accent);
	}
</style>
