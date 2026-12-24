<script lang="ts">
	import Menu from '../components/Menu.svelte';
	import type { ScriptType } from '../script-type-schema.ts';
	import { elementName } from './element-styles.ts';
	import { ariaKeys, elementShortcuts, keyLabel } from './shortcuts.ts';

	// The top bar's element picker (story 2.4): a button showing the current element, opening a
	// list of the type's text elements with the current one ticked and each one's shortcut beside
	// it. Choosing one changes the element and goes back to the script, which the page does. In the
	// phone toolbar (story 2.9) it's compact, the element's name alone, and opens above.
	type Props = {
		type: ScriptType;
		/** The id of the element the cursor is in, once the editor has said. */
		current: string | undefined;
		/** Whether shortcuts are shown as on a Mac (⌘1) rather than elsewhere (Ctrl+1). */
		apple: boolean;
		onpick: (id: string) => void;
		/** In the phone toolbar: the name alone, with the list opening above. */
		compact?: boolean;
	};
	let { type, current, apple, onpick, compact = false }: Props = $props();

	const name = $derived(current === undefined ? '' : elementName(type, current));
	const label = $derived(`Element: ${name}`);
	const choices = $derived.by(() => {
		const digits = new Map(elementShortcuts(type).map(({ id, digit }) => [id, digit]));
		return type.elements
			.filter((element) => element.kind === 'text')
			.map(({ id, name }) => {
				const digit = digits.get(id);
				return { id, name, keys: digit === undefined ? undefined : ['Mod', digit] };
			});
	});
</script>

<Menu {label} align="start" side={compact ? 'above' : 'below'}>
	{#snippet button()}
		{#if !compact}<span class="eyebrow">Element</span>{/if}
		<span class={['name', { compact }]} data-testid={compact ? 'phone-element' : 'toolbar-element'}
			>{name}</span
		>
	{/snippet}
	{#each choices as choice (choice.id)}
		<button
			type="button"
			class="choice"
			aria-current={choice.id === current ? 'true' : undefined}
			aria-keyshortcuts={choice.keys && ariaKeys(choice.keys, apple)}
			onclick={() => onpick(choice.id)}
		>
			<span class="tick" aria-hidden="true">{choice.id === current ? '✓' : ''}</span>
			<span>{choice.name}</span>
			{#if choice.keys}<kbd>{keyLabel(choice.keys, apple)}</kbd>{/if}
		</button>
	{/each}
</Menu>

<style>
	.name {
		min-width: 6.5rem;
		text-align: left;
	}
	/* Wide enough for "Parenthetical", so the toolbar doesn't shift as the element changes. */
	.name.compact {
		min-width: 7.5rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.choice {
		display: grid;
		grid-template-columns: 1rem 1fr auto;
		gap: 0.5rem;
		align-items: baseline;
		min-width: 13rem;
		white-space: nowrap;
	}
	.tick {
		color: var(--accent);
	}
	kbd {
		color: var(--muted);
		font-family: inherit;
		font-size: var(--text-sm);
	}
</style>
