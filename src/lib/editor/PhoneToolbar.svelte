<script lang="ts">
	import IconButton from '../components/IconButton.svelte';
	import Icon from '../components/Icon.svelte';
	import type { ScriptType } from '../script-type-schema.ts';
	import { elementName } from './element-styles.ts';
	import ElementPicker from './ElementPicker.svelte';
	import type { UndoState } from './undo.ts';

	// The phone toolbar (story 2.9), at the bottom of the script page on phones, just above the
	// on-screen keyboard while it's open (keyboard.ts). Phones have no Tab key, so Next does what Tab
	// does and names what it gives ("Character"), greyed out where Tab would do nothing; then the
	// element picker, opening above, and Undo and Redo (owner's choices, 2026-12-23). Bold, italic
	// and underline (2.11) and find (2.12) join it later.
	//
	// Next, Undo and Redo don't take the focus from the script when pressed, so the keyboard stays
	// open. The picker does, while its list is open, and gives it back once an element is chosen.
	type Props = {
		type: ScriptType;
		/** The id of the element the cursor is in. */
		current: string | undefined;
		/** The element Next gives, or undefined where it does nothing. */
		next: string | undefined;
		/** Whether there's anything to undo or redo. */
		can: UndoState;
		/** Whether shortcuts are shown as on a Mac, in the picker's list. */
		apple: boolean;
		/** How many pixels at the bottom of the window the keyboard covers. */
		keyboard: number;
		onnext: () => void;
		onpick: (id: string) => void;
		onundo: () => void;
		onredo: () => void;
	};
	let { type, current, next, can, apple, keyboard, onnext, onpick, onundo, onredo }: Props =
		$props();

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
			disabled={!can.undo}
			onmousedown={keepFocus}
			onclick={onundo}
		/>
		<IconButton
			label="Redo"
			icon="redo"
			disabled={!can.redo}
			onmousedown={keepFocus}
			onclick={onredo}
		/>
	</div>
</div>

<style>
	/* Below the workspace, which shrinks to make room: while the keyboard covers the bottom of the
	   window, the toolbar's padding fills what it covers, so its buttons sit just above it. */
	.phone-toolbar {
		display: none;
		align-items: center;
		gap: 0.375rem;
		padding: 0.375rem 0.5rem calc(0.375rem + var(--keyboard));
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
		/* Wide enough for "Parenthetical", so the toolbar doesn't shift as it changes. */
		min-width: 8.5rem;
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
</style>
