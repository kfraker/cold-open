<script lang="ts">
	import IconButton from '../components/IconButton.svelte';
	import Icon from '../components/Icon.svelte';
	import Menu from '../components/Menu.svelte';
	import type { MarkState } from './script-schema.ts';
	import type { ScriptType } from '../script-type-schema.ts';
	import { elementName } from './element-styles.ts';
	import ElementPicker from './ElementPicker.svelte';
	import { ariaKeys, keyLabel } from './shortcuts.ts';
	import type { UndoState } from './undo.ts';

	// The phone toolbar (story 2.9), at the bottom of the script page on phones, just above the
	// on-screen keyboard while it's open (keyboard.ts). Phones have no Tab key, so Next does what Tab
	// does and names what it gives ("Character"), greyed out where Tab would do nothing; then the
	// element picker, opening above, Undo and Redo (owner's choices, 2026-12-23), and a Text style
	// menu (story 2.11): Bold, Italic and Underline as toggles in a menu that opens above, so three
	// buttons don't crowd the narrowest phone (measured: they'd make the toolbar 458px wide, over the
	// 390px iPhone 14). Choosing one closes the menu and goes back to the script, like the element
	// picker; the Next button's reserved width is narrower too (7rem, was 8.5rem), so "Parenthetical"
	// ellipsizes rather than always fitting, the last of the room this made for the menu.
	//
	// Next, Undo and Redo don't take the focus from the script when pressed, so the keyboard stays
	// open. The pickers do, while their list is open, and give it back once a choice is made.
	type Props = {
		type: ScriptType;
		/** The id of the element the cursor is in. */
		current: string | undefined;
		/** The element Next gives, or undefined where it does nothing. */
		next: string | undefined;
		/** Whether there's anything to undo or redo. */
		can: UndoState;
		/** Whether bold, italic and underline are active at the cursor. */
		marks: MarkState;
		/** Whether shortcuts are shown as on a Mac, in the picker's list. */
		apple: boolean;
		/** How many pixels at the bottom of the window the keyboard covers. */
		keyboard: number;
		onnext: () => void;
		onpick: (id: string) => void;
		onundo: () => void;
		onredo: () => void;
		onbold: () => void;
		onitalic: () => void;
		onunderline: () => void;
	};
	let {
		type,
		current,
		next,
		can,
		marks,
		apple,
		keyboard,
		onnext,
		onpick,
		onundo,
		onredo,
		onbold,
		onitalic,
		onunderline
	}: Props = $props();

	/** How far the buttons rise: the keyboard's height. */
	const lift = $derived(`${keyboard}px`);

	/** Keeps the focus, and so the keyboard, in the script. */
	const keepFocus = (event: MouseEvent) => event.preventDefault();
</script>

<div class="phone-toolbar" role="group" aria-label="Writing tools" style:--keyboard={lift}>
	<button
		type="button"
		class="next"
		disabled={next === undefined}
		onmousedown={keepFocus}
		onclick={onnext}
	>
		<Icon name="next" />
		<span class="visually-hidden">Next{next === undefined ? '' : ':'}</span>
		<span class="next-name" data-testid="phone-next">
			{next === undefined ? '' : elementName(type, next)}
		</span>
	</button>
	<ElementPicker {type} {current} {apple} {onpick} compact />
	<div class="history">
		<IconButton
			label="Undo"
			icon="undo"
			size="sm"
			disabled={!can.undo}
			onmousedown={keepFocus}
			onclick={onundo}
		/>
		<IconButton
			label="Redo"
			icon="redo"
			size="sm"
			disabled={!can.redo}
			onmousedown={keepFocus}
			onclick={onredo}
		/>
	</div>
	<Menu label="Text style" icon="style" align="end" side="above">
		<button
			type="button"
			class="choice"
			aria-pressed={marks.bold}
			aria-keyshortcuts={ariaKeys(['Mod', 'B'], apple)}
			onclick={onbold}
		>
			<span class="tick" aria-hidden="true">{marks.bold ? '✓' : ''}</span>
			<span>Bold</span>
			<kbd>{keyLabel(['Mod', 'B'], apple)}</kbd>
		</button>
		<button
			type="button"
			class="choice"
			aria-pressed={marks.italic}
			aria-keyshortcuts={ariaKeys(['Mod', 'I'], apple)}
			onclick={onitalic}
		>
			<span class="tick" aria-hidden="true">{marks.italic ? '✓' : ''}</span>
			<span>Italic</span>
			<kbd>{keyLabel(['Mod', 'I'], apple)}</kbd>
		</button>
		<button
			type="button"
			class="choice"
			aria-pressed={marks.underline}
			aria-keyshortcuts={ariaKeys(['Mod', 'U'], apple)}
			onclick={onunderline}
		>
			<span class="tick" aria-hidden="true">{marks.underline ? '✓' : ''}</span>
			<span>Underline</span>
			<kbd>{keyLabel(['Mod', 'U'], apple)}</kbd>
		</button>
	</Menu>
</div>

<style>
	/* Below the workspace, which shrinks to make room: while the keyboard covers the bottom of the
	   window, the toolbar's padding fills what it covers, so its buttons sit just above it. */
	.phone-toolbar {
		display: none;
		align-items: center;
		gap: 0.25rem;
		padding: 0.375rem 0.375rem calc(0.375rem + var(--keyboard));
		background: var(--surface);
		border-top: 1px solid var(--border);
	}
	@media (max-width: 49.99rem) {
		.phone-toolbar {
			display: flex;
		}
	}
	.next {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		/* Narrowed from 8.5rem for the Text style menu (story 2.11): "Parenthetical" now ellipsizes
		   instead of always fitting in full, so the toolbar still doesn't shift as it changes. */
		min-width: 7rem;
		height: 2.5rem;
		padding: 0 0.625rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--raised);
		cursor: pointer;
	}
	.next:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.next-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.history {
		display: flex;
		margin-left: auto;
	}
	/* The Text style menu's rows (story 2.11), as the element picker's choices are. */
	.choice {
		display: grid;
		grid-template-columns: 1rem 1fr auto;
		gap: 0.5rem;
		align-items: baseline;
		min-width: 11rem;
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
