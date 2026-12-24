<script lang="ts">
	import Button from '../components/Button.svelte';
	import Dialog from '../components/Dialog.svelte';
	import Menu from '../components/Menu.svelte';
	import { shortcutSheet } from '../editor/shortcuts.ts';
	import type { ScriptType } from '../script-type-schema.ts';

	// The top bar's Help menu (story 2.4), on tablets and desktops. For now it has one item, the keyboard shortcuts, which
	// opens the cheat sheet; the shell also opens it with ? and Ctrl or ⌘ + /. The sheet is built
	// from the script type, so it lists that type's elements and rules.
	type Props = {
		type: ScriptType;
		/** Whether keys are shown as on a Mac (⌘1) rather than elsewhere (Ctrl+1). */
		apple: boolean;
		/** Whether the cheat sheet is open. */
		shortcuts?: boolean;
	};
	let { type, apple, shortcuts = $bindable(false) }: Props = $props();

	const sheet = $derived(shortcutSheet(type, apple));
</script>

<!-- Hidden on phones, where the top bar has no room and the shortcuts need a keyboard (owner's
     choice); ? still opens the sheet there, so it stays outside. -->
<div class="help">
	<Menu label="Help" icon="help" size="md">
		<button type="button" onclick={() => (shortcuts = true)}>Keyboard shortcuts</button>
	</Menu>
</div>

<Dialog open={shortcuts} title="Keyboard shortcuts" onclose={() => (shortcuts = false)}>
	<div class="sheet" data-testid="shortcut-sheet">
		{#each sheet as section (section.title)}
			<section>
				<h3>{section.title}</h3>
				<dl>
					{#each section.rows as row, i (i)}
						<div class="row">
							<dt>
								<!-- As an expression, so formatting can't lose its space. -->
								{#each row.keys as keys, k (k)}{k > 0 ? ', then ' : ''}<kbd>{keys}</kbd>{/each}
							</dt>
							<dd>{row.does}</dd>
						</div>
					{/each}
				</dl>
				{#if section.note}<p class="note">{section.note}</p>{/if}
			</section>
		{/each}
	</div>
	<div class="actions">
		<Button variant="primary" data-autofocus onclick={() => (shortcuts = false)}>Close</Button>
	</div>
</Dialog>

<style>
	.help {
		display: contents;
	}
	@media (max-width: 49.99rem) {
		.help {
			display: none;
		}
	}
	.sheet section + section {
		margin-top: 1rem;
	}
	h3 {
		margin: 0 0 0.375rem;
		color: var(--muted);
		font-size: var(--text-sm);
		font-weight: 600;
	}
	dl {
		margin: 0;
	}
	.note {
		margin: 0.375rem 0 0;
		color: var(--muted);
		font-size: var(--text-sm);
	}
	.row {
		display: grid;
		grid-template-columns: 7.5rem 1fr;
		gap: 0.75rem;
		padding: 0.25rem 0;
	}
	dt {
		white-space: nowrap;
	}
	dd {
		margin: 0;
	}
	kbd {
		padding: 0 0.3rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--raised);
		font-family: inherit;
		font-size: var(--text-sm);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		margin-top: 1.25rem;
	}
</style>
