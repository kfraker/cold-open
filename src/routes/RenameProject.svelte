<script lang="ts">
	// Renaming a project (story 1.7), from the project list's menu and from the project's page: a
	// dialog with the title, filled in and selected, ready to type over. Saving stays on the page,
	// which then shows the new title; a refused title keeps the dialog open with a message beside the
	// field, linked to it so screen readers read it with the field. Covered by the browser tests
	// (e2e/projects.e2e.ts, flow F06).
	import { applyAction, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { Button, Dialog } from '#lib/components/index.ts';
	import { TITLE_MAX } from '#lib/project-title.ts';

	type Props = {
		/** The project being renamed, or null while the dialog is closed. */
		project: { id: string; title: string } | null;
		/** The form action that renames it. */
		action: string;
		/** The dialog closed: saved, cancelled or dismissed. */
		ondone: () => void;
	};
	let { project, action, ondone }: Props = $props();

	const id = $props.id();
	let error = $state<string>();
	let sending = $state(false);
	// Counts the dialog's closings. An answer that comes back after the dialog it was sent from has
	// closed changes nothing in it, so a late refusal isn't shown the next time (review, PR #52).
	let closings = 0;

	function done() {
		closings++;
		error = undefined;
		ondone();
	}
</script>

<Dialog open={project !== null} title="Rename project" onclose={done}>
	{#if project}
		<form
			method="POST"
			{action}
			use:enhance={({ formElement }) => {
				sending = true;
				const sentFrom = closings;
				return async ({ result }) => {
					sending = false;
					const stillOpen = () => closings === sentFrom;
					if (result.type === 'failure') {
						if (!stillOpen()) return;
						error = String(result.data?.renameError);
						formElement.querySelector<HTMLInputElement>('input[name="title"]')!.focus();
					} else if (result.type === 'success') {
						// The page shows the new title before the dialog closes, so focus goes back to a
						// button that's already in its new place. The page's data is reloaded directly:
						// SvelteKit's own update would move focus to the top of the page.
						await invalidateAll();
						if (stillOpen()) done();
					} else await applyAction(result);
				};
			}}
		>
			<input type="hidden" name="id" value={project.id} />
			<div class="field">
				<label for="{id}-title">Title</label>
				<input
					id="{id}-title"
					name="title"
					type="text"
					autocomplete="off"
					maxlength={TITLE_MAX}
					value={project.title}
					aria-invalid={error ? true : undefined}
					aria-describedby={error ? `${id}-error` : undefined}
					data-autofocus
				/>
				{#if error}
					<p id="{id}-error" class="error">{error}</p>
				{/if}
			</div>
			<div class="actions">
				<Button onclick={done}>Cancel</Button>
				<Button type="submit" variant="primary" disabled={sending}>Save</Button>
			</div>
		</form>
	{/if}
</Dialog>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}
	label {
		font-weight: 600;
	}
	input {
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: var(--text-lg);
	}
	input[aria-invalid='true'] {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.error {
		margin: 0;
		font-weight: 700;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.75rem;
		margin-top: 1.25rem;
	}
</style>
