<script lang="ts">
	// A project's page: the script editor (story 2.2). The top bar has the project's title with its
	// menu, which renames it (story 1.7) and, for its owner, deletes it (story 1.8), going back to the
	// list; the save status; and the current element. The details panel shows the element and the
	// project. The current element is a picker that changes it (story 2.4), as Ctrl or ⌘ + 1–8 do in
	// the script.
	//
	// Story 2.6: the script is saved as it's written, about a second after typing pauses
	// (saving.ts), and the top bar says how that's going. Changes that can't reach the server are kept
	// on the device, and the script opens from them next time here. If the sign-in ends, a dialog asks
	// the writer to sign in again, and brings them back to the same place.
	//
	// Story 2.7: every change is kept on the device before it's sent, so a reload or a crashed tab
	// loses nothing. Changes merged with others' (another device's, say, after writing offline) save
	// a snapshot of the server's copy first, and any text the merge couldn't keep, as it was typed
	// into lines deleted elsewhere, is listed above the script, to copy (owner's choice,
	// 2026-12-22).
	//
	// Leaving with changes the server hasn't confirmed (owner's request, 2026-12-20: one click must
	// never lose work): within the app, such as "Your projects" or Back, it saves first and goes once
	// the server confirms, asking only if that fails or takes over 3 seconds (owner's choice,
	// 2026-12-22). Closing the tab, reloading or going to another site gets the browser's own warning.
	// After a confirmed Delete it doesn't ask again. Delete saves first, for up to the same 3 seconds,
	// so the copy in Recently deleted has every word; a save sent after the delete was refused, as
	// the project was gone (owner's choice, 2026-12-23; found in CI on the iPhone 14).
	//
	// Story 2.9: phones have a toolbar at the bottom instead of the top bar's controls, with Next in
	// place of Tab, the element picker, and Undo and Redo, always shown while the script is open
	// here, and just above the on-screen keyboard while it's open, with the cursor in view above it
	// (owner's choices, 2026-12-23).
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { pageTitle } from '#lib';
	import { Button, Dialog, GoogleButton, IconButton, Menu } from '#lib/components/index.ts';
	import { canRebuild, forgetCopy, keepCopy, readCopy } from '#lib/editor/device-copy.ts';
	import ElementPicker from '#lib/editor/ElementPicker.svelte';
	import { elementName } from '#lib/editor/element-styles.ts';
	import { watchKeyboard } from '#lib/editor/keyboard.ts';
	import PhoneToolbar from '#lib/editor/PhoneToolbar.svelte';
	import { ScriptLock } from '#lib/editor/one-tab.ts';
	import {
		announcement,
		Saver,
		saveRequest,
		statusText,
		type SaveStatus,
		type SavingEditor,
		type Unsent
	} from '#lib/editor/saving.ts';
	import type { MarkState } from '#lib/editor/script-schema.ts';
	import { ariaKeys, isApple, keyLabel } from '#lib/editor/shortcuts.ts';
	import type { UndoState } from '#lib/editor/undo.ts';
	import ScriptEditor from '#lib/editor/ScriptEditor.svelte';
	import { scriptType } from '#lib/script-types.ts';
	import AppShell from '#lib/shell/AppShell.svelte';
	import { onMount, tick, untrack } from 'svelte';
	import DeleteProject from '../../DeleteProject.svelte';
	import RenameProject from '../../RenameProject.svelte';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();

	/** How long leaving waits for the last changes to save before asking. */
	const LEAVE_WAIT = 3000;

	// The load only sends a project whose type is known.
	const type = $derived(scriptType(data.project.scriptType)!);
	let element = $state<string>();
	const current = $derived(element === undefined ? undefined : elementName(type, element));

	let editor = $state<ScriptEditor>();
	// Shortcuts are shown as on a Mac once the device is known.
	let apple = $state(false);
	onMount(() => (apple = isApple(navigator.platform)));
	/** Whether there's anything to undo or redo (story 2.8). */
	let can = $state<UndoState>({ undo: false, redo: false });
	/** Whether bold, italic and underline are active at the cursor (story 2.11). */
	let marks = $state<MarkState>({ bold: false, italic: false, underline: false });
	/** What the phone toolbar's Next gives, as Tab would (story 2.9). */
	let next = $state<string>();
	/** How much of the window the on-screen keyboard covers, and so the phone toolbar's lift. */
	let keyboard = $state(0);
	// The cursor stays in view as the keyboard opens and the room for the script shrinks.
	onMount(() =>
		watchKeyboard(window, (inset) => {
			keyboard = inset;
			void tick().then(() => editor?.showCursor());
		})
	);

	let renaming = $state(false);
	let deleting = $state(false);

	/** The script the editor opens: as saved, or rebuilt from the changes kept on this device. */
	let opening = $state<{
		project: string;
		doc: unknown;
		version: number;
		clientID: string;
		unsent?: Unsent;
	} | null>(null);
	let saver: Saver | undefined;
	let status = $state<SaveStatus>('saved');
	let kept = $state(false);
	const shown = $derived(statusText(status, kept));
	/**
	 * What screen readers are told, politely: problems, and that all is saved again after one. Not
	 * each "Saving…" and "Saved" as the writer types, which would talk over them every few seconds.
	 */
	let announced = $state('');
	let signInDismissed = $state(false);
	/** Text a merge couldn't keep, listed for the writer until they close the notice (story 2.7). */
	let lost = $state<string[]>([]);
	/** Which piece of lost text was last copied, to say so. */
	let copied = $state<number>();
	/** Text was lost in a merge, and screen readers are told once all is saved. */
	let lostNews = false;

	/**
	 * Whether this tab edits the script: one tab at a time does (owner's choice, 2026-12-22), as
	 * tabs share the device copy. Checking, here, or in another tab.
	 */
	let editing = $state<'checking' | 'here' | 'elsewhere'>('checking');
	/** This tab was editing until another took it over. */
	let tookOver = $state(false);
	let lock: ScriptLock | undefined;
	/** The script as the server has it, fetched as this tab took over from another. */
	let latest: { doc: unknown; version: number } | undefined;

	// Takes the script for this tab if no other has it, as each project opens.
	$effect(() => {
		const mine = new ScriptLock(projectId, { onlost: handOver });
		lock = mine;
		latest = undefined;
		editing = 'checking';
		tookOver = false;
		void mine.claim().then((claimed) => {
			if (lock === mine) editing = claimed ? 'here' : 'elsewhere';
		});
		return () => {
			void mine.release();
			if (lock === mine) lock = undefined;
		};
	});

	/** Saves what the server doesn't have yet, waiting up to LEAVE_WAIT. Says whether it's all saved. */
	function saveFirst(saving: Saver): Promise<boolean> {
		const waited = new Promise<boolean>((done) => setTimeout(() => done(false), LEAVE_WAIT));
		return Promise.race([saving.flush(), waited]);
	}

	/** Another tab took the script: saves what this one has, or keeps it on the device, and stops. */
	async function handOver() {
		const handing = saver;
		if (handing) {
			await saveFirst(handing);
			await handing.keepOnDevice();
		}
		// Out of the script first: losing focus as the editor is taken off the page told of a
		// change in the middle of Svelte's update, which it refuses (found in testing).
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
		tookOver = true;
		editing = 'elsewhere';
	}

	/**
	 * Takes the script from the other tab, once it has saved, and opens it as the server has it
	 * now. Offline, or if that fails, it opens as this page loaded it, and from the changes the other
	 * tab kept on the device; the first save catches up with anything else.
	 */
	async function editHere() {
		const taking = lock!;
		editing = 'checking';
		await taking.take();
		const fresh = await fetch(`/api/projects/${projectId}/script`, {
			// Not waited for long: the page has the script as it loaded, and the other tab's copy.
			signal: AbortSignal.timeout(LEAVE_WAIT)
		})
			.then((response) => (response.ok ? response.json() : undefined))
			.catch(() => undefined);
		// Another tab may have taken it meanwhile, or this one moved on to another project.
		if (lock !== taking || !taking.held) return;
		latest = fresh as typeof latest;
		editing = 'here';
	}

	// Opens the project's script, from the device copy if there is one. Runs again if the page
	// opens another project without being rebuilt (code review, 2026-12-21), starting afresh, but
	// not when the page's data is only refreshed, as renaming does: that rebuilt the editor from
	// the script as last saved, losing words not yet sent (story 2.6). A refresh also brings a new
	// `params`, so this follows the id alone.
	const projectId = $derived(params.id);
	$effect(() => {
		const project = projectId;
		opening = null;
		if (editing !== 'here') return;
		const { writer, project: opened } = untrack(() => data);
		const script = latest ?? untrack(() => data.script);
		const openedType = scriptType(opened.scriptType)!;
		let stale = false;
		status = 'saved';
		kept = false;
		announced = '';
		signInDismissed = false;
		lost = [];
		copied = undefined;
		lostNews = false;
		void readCopy(writer, project).then((copy) => {
			if (stale) return;
			// One that can't be rebuilt is passed over, and the script opens as saved (code review).
			opening =
				copy && canRebuild(openedType, copy)
					? {
							project,
							doc: JSON.parse(copy.doc),
							version: copy.version,
							clientID: copy.clientID,
							unsent: copy
						}
					: { project, doc: script.doc, version: script.version, clientID: crypto.randomUUID() };
		});
		return () => {
			stale = true;
			saver?.destroy();
			saver = undefined;
		};
	});

	/** The editor is built: saving starts, sending any changes kept on the device at once. */
	function ready(view: SavingEditor) {
		const { project, doc, version, clientID, unsent } = opening!;
		const writer = data.writer;
		saver = new Saver({
			editor: view,
			clientID,
			base: { doc: view.state.schema.nodeFromJSON(doc), version },
			kept: unsent !== undefined,
			merged: unsent?.merged,
			saved: unsent?.saved,
			fetchLatest: (signal) => fetch(`/api/projects/${project}/script`, { signal }),
			onlost: (pieces) => {
				lost = [...lost, ...pieces];
				copied = undefined;
				lostNews = true;
			},
			send: (save, signal) =>
				fetch(
					`/api/projects/${project}/script`,
					saveRequest(save, signal, document.visibilityState === 'hidden')
				),
			keep: (copy) =>
				copy
					? keepCopy({ ...copy, userId: writer, projectId: project })
					: forgetCopy(writer, project, clientID),
			onstatus: (next, isKept) => {
				const told = announcement(
					{ status, kept },
					{ status: next, kept: isKept },
					announced,
					lostNews ? lostHeading(lost.length) : undefined
				);
				status = next;
				kept = isKept;
				announced = told.said;
				if (told.lostTold) lostNews = false;
			}
		});
		if (unsent) saver.retry();
	}

	// The network is back, or the page is being hidden or closed.
	function online() {
		saver?.retry();
	}
	function hidden() {
		if (document.visibilityState !== 'hidden' || !saver?.unsaved) return;
		void saver.keepOnDevice();
		saver.retry();
	}

	/** Where the writer asked to go, while the dialog asks whether to leave. */
	let leavingTo = $state<{ url: URL; delta?: number; unload: boolean } | null>(null);
	/** Saving before going on, for up to LEAVE_WAIT. */
	let waitingToLeave = false;
	/** The writer chose Leave, or is going to sign in, so the next navigation goes ahead. */
	let leaving = false;

	beforeNavigate((navigation) => {
		if (leaving || !saver?.unsaved) return;
		// Deleted: the project is in Recently deleted, and the writer has already confirmed.
		if (navigation.to?.url.searchParams.has('deleted')) return;
		navigation.cancel();
		// Leaving the app or the tab: cancelling has the browser ask instead.
		if (navigation.type === 'leave' || !navigation.to) return;
		if (waitingToLeave) return;
		// Back and Forward are undone by cancelling, so going on goes the same number of steps again.
		const delta = navigation.type === 'popstate' ? navigation.delta : undefined;
		const to = { url: navigation.to.url, delta, unload: navigation.willUnload };
		waitingToLeave = true;
		const leavingSaver = saver;
		void saveFirst(saver).then(async (saved) => {
			if (saved) {
				waitingToLeave = false;
				go(to);
				return;
			}
			// Kept on the device first, so the question can say they're safe here.
			await leavingSaver.keepOnDevice();
			waitingToLeave = false;
			leavingTo = to;
		});
	});

	function go(to: { url: URL; delta?: number; unload: boolean }) {
		leaving = true;
		// A link that loads a whole new page (another site, or a file) goes as the browser would.
		if (to.unload) location.assign(to.url);
		else if (to.delta) history.go(to.delta);
		// The address the writer was already on their way to, as SvelteKit resolved it. If it
		// can't go after all, the page stays, and asks again next time.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		else goto(to.url).catch(() => (leaving = false));
	}

	function leave() {
		const to = leavingTo!;
		leavingTo = null;
		go(to);
	}

	/** Puts the cursor on the Edit here button as the notice shows, as it would be in the script. */
	function focusButton(element: HTMLElement) {
		element.querySelector('button')?.focus();
	}

	/** The notice's heading for text a merge couldn't keep. */
	function lostHeading(count: number) {
		return count === 1
			? 'Merged – 1 piece of your text couldn’t be kept'
			: `Merged – ${count} pieces of your text couldn’t be kept`;
	}

	/** Copies a piece of lost text, to paste back in where the writer wants it. */
	async function copyLost(index: number) {
		try {
			await navigator.clipboard.writeText(lost[index]!);
			copied = index;
		} catch {
			// The browser refused: the text is still there to select and copy by hand.
			copied = undefined;
		}
	}

	/** Going to sign in again: the changes are already kept on the device. */
	function signIn() {
		leaving = true;
	}
</script>

<svelte:head>
	<title>{pageTitle(data.project.title)}</title>
</svelte:head>

<svelte:window ononline={online} />
<svelte:document onvisibilitychange={hidden} />

<AppShell scriptType={type}>
	{#snippet title()}
		<a class="back" href={resolve('/')}>Your projects</a>
		<h1 class="script-title">{data.project.title}</h1>
		<Menu label="Project actions for {data.project.title}">
			<button type="button" onclick={() => (renaming = true)}>Rename</button>
			<!-- Only the owner can delete a project (story 1.8). -->
			{#if data.role === 'owner'}
				<button type="button" class="danger" onclick={() => (deleting = true)}>Delete</button>
			{/if}
		</Menu>
	{/snippet}

	{#snippet tools(drawerOpen)}
		<!-- Only while this tab edits the script: another tab's status isn't known here. -->
		{#if opening}
			<p class="status" class:warn={shown.warn} data-testid="save-status">{shown.text}</p>
		{/if}
		<p class="visually-hidden" role="status">{announced}</p>
		<!-- Inert while a drawer is open, as everything behind a drawer is (code review), and while
			 another tab edits the script. -->
		<!-- Undo and redo (story 2.8, owner's choice 2026-12-23): icons with their keys in a tooltip,
			 greyed out with nothing to undo or redo. On phones, they're in the phone toolbar (2.9). -->
		<div class="history" inert={drawerOpen || !opening}>
			<IconButton
				label="Undo"
				icon="undo"
				title="Undo ({keyLabel(['Mod', 'Z'], apple)})"
				aria-keyshortcuts={ariaKeys(['Mod', 'Z'], apple)}
				disabled={!can.undo}
				onclick={() => editor!.undoChange()}
			/>
			<IconButton
				label="Redo"
				icon="redo"
				title="Redo ({keyLabel(['Mod', 'Shift', 'Z'], apple)})"
				aria-keyshortcuts="{ariaKeys(['Mod', 'Shift', 'Z'], apple)} {ariaKeys(['Mod', 'Y'], apple)}"
				disabled={!can.redo}
				onclick={() => editor!.redoChange()}
			/>
		</div>
		<!-- Bold, italic and underline (story 2.11): pressed state shown with aria-pressed, as a
			 screen reader announces it. On phones, they're in the phone toolbar (2.9). -->
		<div class="styles" inert={drawerOpen || !opening}>
			<IconButton
				label="Bold"
				icon="bold"
				title="Bold ({keyLabel(['Mod', 'B'], apple)})"
				aria-keyshortcuts={ariaKeys(['Mod', 'B'], apple)}
				aria-pressed={marks.bold}
				onclick={() => editor!.toggleBold()}
			/>
			<IconButton
				label="Italic"
				icon="italic"
				title="Italic ({keyLabel(['Mod', 'I'], apple)})"
				aria-keyshortcuts={ariaKeys(['Mod', 'I'], apple)}
				aria-pressed={marks.italic}
				onclick={() => editor!.toggleItalic()}
			/>
			<IconButton
				label="Underline"
				icon="underline"
				title="Underline ({keyLabel(['Mod', 'U'], apple)})"
				aria-keyshortcuts={ariaKeys(['Mod', 'U'], apple)}
				aria-pressed={marks.underline}
				onclick={() => editor!.toggleUnderline()}
			/>
		</div>
		<div class="element" inert={drawerOpen || !opening}>
			<ElementPicker {type} current={element} {apple} onpick={(id) => editor!.changeElement(id)} />
		</div>
	{/snippet}

	{#snippet bottom(drawerOpen)}
		{#if opening}
			<div inert={drawerOpen}>
				<PhoneToolbar
					{type}
					current={element}
					{next}
					{can}
					{marks}
					{apple}
					{keyboard}
					onnext={() => editor!.nextLine()}
					onpick={(id) => editor!.changeElement(id)}
					onundo={() => editor!.undoChange()}
					onredo={() => editor!.redoChange()}
					onbold={() => editor!.toggleBold()}
					onitalic={() => editor!.toggleItalic()}
					onunderline={() => editor!.toggleUnderline()}
				/>
			</div>
		{/if}
	{/snippet}

	{#snippet details()}
		<div class="details-body">
			<section>
				<h2 class="eyebrow">Element</h2>
				<p class="current" data-testid="details-element">{current ?? ''}</p>
			</section>
			<section>
				<h2 class="eyebrow">Project</h2>
				<p>
					{type.name}{data.role === 'co-writer' ? ', as co-writer' : ''}
				</p>
			</section>
		</div>
	{/snippet}

	{#if opening && lost.length}
		<section class="lost" aria-labelledby="lost-heading">
			<div class="lost-top">
				<h2 id="lost-heading">{lostHeading(lost.length)}</h2>
				<Button size="sm" onclick={() => (lost = [])}>Close</Button>
			</div>
			<p>
				{lost.length === 1 ? 'It was' : 'They were'} in lines deleted elsewhere while you wrote, so
				{lost.length === 1 ? 'it’s' : 'they’re'} not in the script. A copy of the script from before the
				merge was saved.
			</p>
			<ul>
				{#each lost as piece, index (index)}
					<li>
						<span class="lost-text">“{piece}”</span>
						<Button size="sm" onclick={() => copyLost(index)}>
							{copied === index ? 'Copied' : 'Copy'}<span class="visually-hidden">
								“{piece.length > 40 ? `${piece.slice(0, 40)}…` : piece}”</span
							>
						</Button>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if opening}
		{#key opening}
			<ScriptEditor
				bind:this={editor}
				{type}
				label="Script"
				script={{
					doc: opening.doc as object,
					version: opening.version,
					clientID: opening.clientID,
					unsent: opening.unsent
				}}
				onelement={(id) => (element = id)}
				onchange={() => saver?.changed()}
				onready={ready}
				onundo={(state) => (can = state)}
				onnext={(target) => (next = target)}
				onmarks={(state) => (marks = state)}
			/>
		{/key}
	{:else if editing === 'elsewhere'}
		<section class="elsewhere" aria-labelledby="elsewhere-heading">
			<h2 id="elsewhere-heading">
				{tookOver ? 'Now being edited in another tab' : 'Open in another tab'}
			</h2>
			<p>
				{#if tookOver}
					Another tab took over this script, with your changes from here. A script is edited in one
					tab at a time.
				{:else}
					A script is edited in one tab at a time. Edit it here instead, and the other tab saves its
					changes and stops.
				{/if}
			</p>
			<div use:focusButton>
				<Button onclick={editHere}>Edit here</Button>
			</div>
		</section>
	{/if}

	<Dialog open={leavingTo !== null} title="Leave before saving?" onclose={() => (leavingTo = null)}>
		<p class="dialog-text">
			{#if kept}
				Your latest changes haven’t reached the server yet. They’re kept on this device, and are
				sent when you next open this script here.
			{:else}
				Your latest changes haven’t reached the server yet, and will be lost.
			{/if}
		</p>
		<div class="dialog-actions">
			<Button onclick={() => (leavingTo = null)} data-autofocus>Stay</Button>
			<Button variant="danger" onclick={leave}>Leave</Button>
		</div>
	</Dialog>

	<Dialog
		open={status === 'signed-out' && !signInDismissed}
		title="Sign in to keep saving"
		onclose={() => (signInDismissed = true)}
	>
		<p class="dialog-text">
			{#if kept}
				Your sign-in has ended. Your changes are kept on this device, and save once you’re signed in
				again.
			{:else}
				Your sign-in has ended. Your latest changes save once you’re signed in again.
			{/if}
		</p>
		<form
			class="dialog-actions"
			method="POST"
			action="/sign-in?returnTo={encodeURIComponent(`/projects/${params.id}`)}"
			onsubmit={signIn}
		>
			<GoogleButton data-autofocus />
		</form>
	</Dialog>

	<RenameProject
		project={renaming ? { id: params.id, title: data.project.title } : null}
		action="?/rename"
		ondone={() => (renaming = false)}
	/>
	<DeleteProject
		project={deleting ? { id: params.id, title: data.project.title } : null}
		action="?/delete"
		ondone={() => (deleting = false)}
		before={async () => {
			if (saver) await saveFirst(saver);
		}}
	/>
</AppShell>

<style>
	.back,
	.status {
		color: var(--muted);
		font-size: var(--text-sm);
		white-space: nowrap;
	}
	.script-title {
		min-width: 0;
		margin: 0;
		overflow: hidden;
		font-size: var(--text-lg);
		font-weight: 650;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* The menu button sits on the title's line, not its text's baseline. */
	.script-title + :global(*) {
		align-self: center;
	}
	.status {
		margin: 0;
	}
	.history,
	.styles {
		display: flex;
	}
	.status.warn {
		color: var(--danger);
		font-weight: 600;
	}
	.dialog-text {
		margin: 0;
		color: var(--muted);
	}
	.dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.75rem;
		margin-top: 1.25rem;
	}
	.elsewhere {
		max-width: 34rem;
		margin: 3rem auto;
		padding: 0 1rem;
		text-align: center;
	}
	.elsewhere h2 {
		margin: 0 0 0.5rem;
		font-size: var(--text-lg);
	}
	.elsewhere p {
		margin: 0 0 1.25rem;
		color: var(--muted);
	}
	.lost {
		max-width: 44rem;
		margin: 1rem auto 0;
		padding: 0.875rem 1rem;
		border: 1px solid var(--border);
		border-left: 4px solid var(--accent);
		border-radius: var(--radius);
		background: var(--raised);
		color: var(--text);
	}
	.lost-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.lost h2 {
		margin: 0;
		font-size: var(--text-md);
	}
	.lost p {
		margin: 0.25rem 0 0.75rem;
		color: var(--muted);
	}
	.lost ul {
		display: grid;
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.lost li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}
	.lost-text {
		min-width: 0;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.details-body section + section {
		margin-top: 1.125rem;
	}
	.details-body h2 {
		margin: 0 0 0.25rem;
	}
	.details-body p {
		margin: 0;
	}
	.current {
		font-size: var(--text-xl);
		font-weight: 600;
	}
	/* Phones: the title takes the room, and the project list is a Back away. The element picker and
	   Undo and Redo are in the phone toolbar at the bottom instead (story 2.9). */
	@media (max-width: 49.99rem) {
		.back,
		.history,
		.styles,
		.element {
			display: none;
		}
	}
</style>
