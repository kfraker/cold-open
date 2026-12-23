<script lang="ts">
	// Deleting a project (story 1.8), from the project list's menu and from the project's page: a
	// dialog asking to confirm, which says the project can be restored from Recently deleted for 30
	// days. Cancel starts with focus, so pressing Enter by mistake deletes nothing. Once Delete is
	// pressed, the dialog stays until the answer comes: the project is being deleted, so it can't be
	// cancelled, and closing it would hide that (review, PR #53). Covered by the
	// browser tests (e2e/trash.e2e.ts, flow F08). On the project's page, the script is saved first,
	// so the copy in Recently deleted has every word (owner's choice, 2026-12-23).
	import { applyAction, enhance } from '$app/forms';
	import { Button, Dialog } from '#lib/components/index.ts';
	import { TRASH_DAYS } from '#lib/trash.ts';

	type Props = {
		/** The project being deleted, or null while the dialog is closed. */
		project: { id: string; title: string } | null;
		/** The form action that deletes it. */
		action: string;
		/** The dialog closed without deleting: cancelled or dismissed. */
		ondone: () => void;
		/** It was deleted, and the action answered on this page rather than going to another. */
		ondeleted?: (project: { id: string; title: string }) => void;
		/** Done once Delete is pressed, before the project is deleted, such as saving the script. */
		before?: () => Promise<unknown>;
	};
	let { project, action, ondone, ondeleted, before }: Props = $props();

	let sending = $state(false);
</script>

<Dialog open={project !== null} title="Delete “{project?.title}”?" onclose={ondone} busy={sending}>
	{#if project}
		{@const deleting = project}
		<form
			method="POST"
			{action}
			use:enhance={async () => {
				sending = true;
				await before?.();
				return async ({ result }) => {
					sending = false;
					if (result.type === 'success') ondeleted?.(deleting);
					else await applyAction(result);
				};
			}}
		>
			<input type="hidden" name="id" value={project.id} />
			<p>
				It moves to Recently deleted, where you can restore it for {TRASH_DAYS} days. Until then, no one
				can open it.
			</p>
			<div class="actions">
				<Button onclick={ondone} disabled={sending} data-autofocus>Cancel</Button>
				<Button type="submit" variant="danger" disabled={sending}>Delete</Button>
			</div>
		</form>
	{/if}
</Dialog>

<style>
	p {
		margin: 0;
		color: var(--muted);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.75rem;
		margin-top: 1.25rem;
	}
</style>
