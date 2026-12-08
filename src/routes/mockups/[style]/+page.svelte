<script lang="ts">
	import '@fontsource/courier-prime/400.css';
	import '@fontsource/courier-prime/700.css';
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { pageTitle } from '#lib';
	import { Button, IconButton, ToggleGroup } from '#lib/components/index.ts';
	import { LOOKS } from '#lib/design/looks.ts';
	import AppShell, { type Layout } from '#lib/shell/AppShell.svelte';
	import type { PageProps } from './$types';

	// A static mockup of the editor for story 0.10: nothing here saves or edits. It shows the app
	// shell (story 1.1) around a script page in one look, so the owner can compare looks. Every look
	// shares this one layout and the base components; a look only changes the colours.

	let { data }: PageProps = $props();
	const style = $derived(data.style);

	// Each mockup page shows its own look. Choosing a look in Settings saves it, as anywhere, and
	// moves to that look's mockup, keeping focus in the menu so the arrow keys can go on to the next.
	// It replaces the history entry, so previewing every look doesn't take as many Backs to leave.
	const showLook = (id: string) =>
		goto(resolve('/mockups/[style]', { style: id }), { reset: false, replaceState: true });

	// A scene link moves focus to the scene, not back to the Navigator button. A click that opens
	// the link in a new tab or window leaves this one alone.
	async function goToScene(
		event: MouseEvent,
		n: number,
		closeDrawers: (options?: { returnFocus?: boolean }) => void
	) {
		if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
		closeDrawers({ returnFocus: false });
		await tick();
		const scene = document.getElementById(`scene-${n}`);
		scene?.setAttribute('tabindex', '-1');
		scene?.focus();
	}

	// Page zoom. Unset, the page is actual size (8.5in is 816 CSS pixels) or smaller if there isn't
	// room. A step makes it exactly that size, scrolling sideways if it's wider than the workspace.
	// Fit width fills the workspace.
	const PAGE_WIDTH = 816;
	const ZOOM_STEPS = [50, 67, 75, 90, 100, 110, 125, 150, 175, 200];
	let zoom = $state<number | 'fit' | null>(null);
	let frameWidth = $state(PAGE_WIDTH);
	const shownZoom = $derived(Math.round((frameWidth / PAGE_WIDTH) * 100));
	const zoomOutTo = $derived(ZOOM_STEPS.findLast((step) => step < shownZoom));
	const zoomInTo = $derived(ZOOM_STEPS.find((step) => step > shownZoom));
	// Said aloud only when the writer changes the zoom, not each time the window or a panel resizes.
	let zoomAnnouncement = $state('');
	function setZoom(next: number | 'fit' | null) {
		zoom = next;
		zoomAnnouncement =
			typeof next === 'number' ? `Zoom ${next}%` : next ? 'Zoom: fit width' : 'Zoom: actual size';
	}

	// Phones hide the zoom control, so a zoom set in a wider window can't stay stuck on.
	let layout = $state<Layout>('wide');
	$effect(() => {
		if (layout === 'narrow') zoom = null;
	});

	const ELEMENTS = [
		'Scene heading',
		'Action',
		'Character',
		'Parenthetical',
		'Dialogue',
		'Transition'
	];
	let element = $state('Dialogue');

	const TABS = ['Scenes', 'Characters', 'Notes'] as const;
	type Tab = (typeof TABS)[number];
	let tab = $state<Tab>('Scenes');

	const SCENES = [
		{ n: 11, heading: 'EXT. FISH MARKET - DAY', page: 9 },
		{ n: 12, heading: "INT. MAREN'S TRUCK - MOVING", page: 10 },
		{ n: 13, heading: 'EXT. HARBOR ROAD - NIGHT', page: 11 },
		{ n: 14, heading: "INT. HARBOR MASTER'S OFFICE - NIGHT", page: 12 },
		{ n: 15, heading: 'EXT. BREAKWATER - CONTINUOUS', page: 12 },
		{ n: 16, heading: 'EXT. NORTH BEACON - NIGHT', page: 13 },
		{ n: 17, heading: 'INT. COAST GUARD STATION - LATER', page: 15 }
	];
	const CHARACTERS = [
		{ name: 'Maren Okafor', scenes: 21 },
		{ name: 'Teddy Voss', scenes: 9 },
		{ name: 'Ines Duarte', scenes: 6 },
		{ name: 'Harbor Pilot', scenes: 2 }
	];
	const NOTES = [
		'Plant the north beacon earlier, maybe scene 3?',
		'Teddy needs one warm moment before act two.',
		'Check tide times for the breakwater night shoot.'
	];

	type Line = { type: string; text: string; scene?: number; caret?: boolean };
	const SCRIPT: Line[] = [
		{ type: 'scene', text: "INT. HARBOR MASTER'S OFFICE - NIGHT", scene: 14 },
		{
			type: 'action',
			text: 'Rain needles the window. A desk lamp throws a hard circle of light over tide charts and a cold mug of coffee.'
		},
		{
			type: 'action',
			text: 'MAREN OKAFOR (40s, oilskin coat, no patience left) shoulders the door open and drops a soaked logbook on the desk.'
		},
		{ type: 'character', text: 'MAREN' },
		{ type: 'dialogue', text: 'You told them the channel was clear.' },
		{ type: 'character', text: 'TEDDY' },
		{ type: 'parenthetical', text: '(not looking up)' },
		{ type: 'dialogue', text: 'I told them what the radar told me.' },
		{ type: 'character', text: 'MAREN' },
		{ type: 'dialogue', text: "Your radar's been lying since August." },
		{
			type: 'action',
			text: 'Teddy finally looks up. Behind him, through the streaked glass, a single red light blinks out on the breakwater.'
		},
		{ type: 'character', text: 'TEDDY' },
		{ type: 'dialogue', text: "That's the north beacon." },
		{ type: 'character', text: 'MAREN' },
		{ type: 'dialogue', text: 'That was the north beacon.', caret: true },
		{ type: 'transition', text: 'CUT TO:' },
		{ type: 'scene', text: 'EXT. BREAKWATER - CONTINUOUS', scene: 15 },
		{
			type: 'action',
			text: "Wind. Spray. Maren's flashlight beam staggers along the wet concrete toward the dark tower at the end."
		}
	];
	const ON_PAGE = new Set(SCRIPT.map((line) => line.scene).filter((n) => n !== undefined));
</script>

<svelte:head>
	<title>{pageTitle(`Mockup: ${style.name}`)}</title>
</svelte:head>

<AppShell look={style.id} onlookchange={showLook} bind:layout>
	{#snippet banner(drawerOpen)}
		<nav class="switcher" aria-label="Mockups" inert={drawerOpen}>
			<span class="switcher-label">Design mockup</span>
			<ul>
				{#each LOOKS as other (other.id)}
					<li>
						<a
							href={resolve('/mockups/[style]', { style: other.id })}
							aria-current={other.id === style.id ? 'page' : undefined}>{other.name}</a
						>
					</li>
				{/each}
			</ul>
			<p class="switcher-summary">{style.summary}</p>
		</nav>
	{/snippet}

	{#snippet title()}
		<span class="brand">Cold Open</span>
		<h1 class="script-title">Low Tide</h1>
		<span class="draft">Second draft</span>
	{/snippet}

	{#snippet tools(drawerOpen)}
		<p class="status" data-testid="save-status"><span class="dot"></span>Saved</p>
		<label class="element-picker" inert={drawerOpen}>
			<span class="eyebrow">Element</span>
			<select bind:value={element}>
				{#each ELEMENTS as name (name)}<option>{name}</option>{/each}
			</select>
		</label>
		<div class="zoom" role="group" aria-label="Zoom" inert={drawerOpen}>
			<IconButton
				label="Zoom out"
				icon="zoom-out"
				size="sm"
				disabled={zoomOutTo === undefined}
				onclick={() => setZoom(zoomOutTo ?? zoom)}
			/>
			<output class="zoom-level" data-testid="zoom-level">{shownZoom}%</output>
			<span class="visually-hidden" aria-live="polite">{zoomAnnouncement}</span>
			<IconButton
				label="Zoom in"
				icon="zoom-in"
				size="sm"
				disabled={zoomInTo === undefined}
				onclick={() => setZoom(zoomInTo ?? zoom)}
			/>
			<span class="fit">
				<Button
					size="sm"
					pressed={zoom === 'fit'}
					onclick={() => setZoom(zoom === 'fit' ? null : 'fit')}>Fit width</Button
				>
			</span>
		</div>
	{/snippet}

	{#snippet navigator(closeDrawers)}
		<div class="tabs">
			<ToggleGroup label="Show" options={TABS} bind:value={tab} />
		</div>
		{#if tab === 'Scenes'}
			<ol class="list">
				{#each SCENES as scene (scene.n)}
					<li>
						{#if ON_PAGE.has(scene.n)}
							<a
								href="#scene-{scene.n}"
								aria-current={scene.n === 14 ? 'location' : undefined}
								onclick={(event) => goToScene(event, scene.n, closeDrawers)}
							>
								<span class="scene-number">{scene.n}</span>
								<span class="scene-heading">{scene.heading}</span>
								<span class="count">p. {scene.page}</span>
							</a>
						{:else}
							<!-- Only page 12 is in the mockup, so other scenes aren't links. -->
							<span class="item">
								<span class="scene-number">{scene.n}</span>
								<span class="scene-heading">{scene.heading}</span>
								<span class="count">p. {scene.page}</span>
							</span>
						{/if}
					</li>
				{/each}
			</ol>
		{:else if tab === 'Characters'}
			<ul class="list">
				{#each CHARACTERS as character (character.name)}
					<li>
						<span class="item">
							<span class="scene-heading">{character.name}</span>
							<span class="count">{character.scenes} scenes</span>
						</span>
					</li>
				{/each}
			</ul>
		{:else}
			<ul class="list">
				{#each NOTES as note (note)}<li><span class="item note">{note}</span></li>{/each}
			</ul>
		{/if}
	{/snippet}

	{#snippet details()}
		<div class="details-body">
			<h2>Scene 14</h2>
			<p class="meta">Page 12 · 1⅛ pages · Night</p>
			<section>
				<h3 class="eyebrow">Synopsis</h3>
				<p>Maren confronts Teddy about the false all-clear. The north beacon goes dark.</p>
			</section>
			<section>
				<h3 class="eyebrow">In this scene</h3>
				<ul class="chips">
					<li>Maren Okafor</li>
					<li>Teddy Voss</li>
				</ul>
			</section>
			<section>
				<h3 class="eyebrow">Location</h3>
				<p>Harbor master's office</p>
			</section>
			<section>
				<h3 class="eyebrow">Note</h3>
				<p class="card">{NOTES[0]}</p>
			</section>
			<div class="add-note">
				<Button variant="primary">Add note</Button>
			</div>
		</div>
	{/snippet}

	<div
		class="page-frame"
		data-zoom={zoom ?? undefined}
		style:width={typeof zoom === 'number' ? `${(PAGE_WIDTH * zoom) / 100}px` : undefined}
		bind:clientWidth={frameWidth}
	>
		<article class="page" aria-label="Script, page 12">
			<span class="page-number">12.</span>
			{#each SCRIPT as line, i (i)}
				<p class="line {line.type}" id={line.scene ? `scene-${line.scene}` : undefined}>
					{line.text}{#if line.caret}<span class="caret" aria-hidden="true"></span>{/if}
				</p>
			{/each}
		</article>
	</div>

	{#snippet bottom(drawerOpen)}
		<div class="element-bar" inert={drawerOpen}>
			<ToggleGroup label="Element" options={ELEMENTS} variant="pills" bind:value={element} />
		</div>
	{/snippet}
</AppShell>

<style>
	/* ---------- Shared structure ---------- */
	/* The shell (AppShell) draws the frame; these are the mockup's own parts. The accent is kept for
	   the things that matter (the current scene, the active tab, the save light, the main button),
	   so each look's colour carries it without changing any shapes. */
	ul,
	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* One line at every width, so no look's summary can wrap it and move the layout below. */
	.switcher {
		display: flex;
		align-items: center;
		gap: 0.25rem 1rem;
		padding: 0.375rem 1rem;
		background: var(--raised);
		border-bottom: 1px solid var(--border);
		font-size: var(--text-sm);
	}
	.switcher-label {
		flex: none;
	}
	.switcher ul {
		display: flex;
		gap: 0.25rem;
		min-width: 0;
	}
	.switcher li {
		flex: none;
		white-space: nowrap;
	}
	.switcher a {
		display: inline-block;
		padding: 0.125rem 0.5rem;
		border-radius: var(--radius);
		color: var(--text);
	}
	.switcher a[aria-current='page'] {
		background: var(--accent);
		color: var(--on-accent);
		text-decoration: none;
	}
	.switcher-label,
	.switcher-summary {
		margin: 0;
		color: var(--muted);
	}
	.switcher-summary {
		flex: 1 1 0;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.script-title {
		margin: 0;
		font-size: var(--text-lg);
		font-weight: 650;
		white-space: nowrap;
	}
	.brand,
	.draft {
		color: var(--muted);
		font-size: var(--text-sm);
		white-space: nowrap;
	}
	.status {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		margin: 0;
		color: var(--muted);
		font-size: var(--text-sm);
	}
	.dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: var(--accent);
		box-shadow: 0 0 0.375rem var(--accent);
	}
	.element-picker {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.zoom {
		display: flex;
		align-items: center;
		gap: 0.125rem;
	}
	.zoom-level {
		min-width: 3rem;
		color: var(--muted);
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		text-align: center;
	}
	.fit {
		margin-left: 0.25rem;
	}

	.line:focus:not(:focus-visible) {
		outline: none;
	}
	@media (max-width: 74.99rem) {
		/* Room for the zoom control in a narrower window: just the script's title, no labels. */
		.brand,
		.draft {
			display: none;
		}
		/* Hidden from sight, still the select's name for screen readers. */
		.element-picker .eyebrow {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
	.tabs {
		padding: 0.625rem;
		border-bottom: 1px solid var(--border);
	}
	.list {
		padding: 0.375rem;
	}
	.list a,
	.item {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		padding: 0.5rem 0.625rem;
		border-radius: var(--radius);
		color: var(--text);
		text-decoration: none;
	}
	.list a:hover {
		background: var(--raised);
	}
	.list a[aria-current='location'] {
		background: var(--raised);
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.list a[aria-current='location'] .scene-number {
		color: var(--accent);
		font-weight: 600;
	}
	.scene-number {
		flex: none;
		min-width: 1.5rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.scene-heading {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--text-sm);
	}
	.note {
		white-space: normal;
		font-size: var(--text-base);
	}
	.count {
		flex: none;
		color: var(--muted);
		font-size: var(--text-xs);
	}

	.details-body h2 {
		margin: 0;
		font-size: var(--text-xl);
	}
	.details-body section {
		margin-top: 1.125rem;
	}
	.details-body h3 {
		margin: 0 0 0.25rem;
	}
	.details-body p {
		margin: 0;
	}
	.meta {
		color: var(--muted);
		font-size: var(--text-sm);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
	}
	.chips li {
		padding: 0.125rem 0.625rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-pill);
		background: var(--raised);
		font-size: var(--text-sm);
	}
	.card {
		padding: 0.625rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--raised);
	}
	.add-note {
		margin-top: 1.25rem;
	}

	/* ---------- The script page: US Letter, 12pt Courier Prime, 6 lines to the inch ---------- */
	.page-frame {
		container-type: inline-size;
		width: min(100%, 816px);
		margin: 0 auto;
	}
	/* Fit width fills the workspace, up to the top zoom step (200%). */
	.page-frame[data-zoom='fit'] {
		width: 100%;
		max-width: 1632px;
	}
	.page {
		/* 1in is 100cqi / 8.5; a 12pt line is a sixth of that. */
		--in: calc(100cqi / 8.5);
		--line: calc(var(--in) / 6);
		position: relative;
		aspect-ratio: 8.5 / 11;
		overflow: hidden;
		padding: var(--in) var(--in) var(--in) calc(var(--in) * 1.5);
		background: var(--page);
		color: var(--ink);
		box-shadow: var(--shadow-page);
		font-family: var(--font-script);
		font-size: var(--line);
		line-height: var(--line);
	}
	.page-number {
		position: absolute;
		top: calc(var(--in) / 2);
		right: var(--in);
		color: var(--page-muted);
	}
	.line {
		position: relative;
		margin: var(--line) 0 0;
		max-width: calc(var(--in) * 6);
	}
	.scene {
		margin-top: calc(var(--line) * 2);
		font-weight: 700;
		text-transform: uppercase;
	}
	.line:first-of-type {
		margin-top: 0;
	}
	.character {
		margin-left: calc(var(--in) * 2.2);
		text-transform: uppercase;
	}
	.parenthetical {
		margin: 0 0 0 calc(var(--in) * 1.6);
		max-width: calc(var(--in) * 2);
	}
	.dialogue {
		margin: 0 0 0 var(--in);
		max-width: calc(var(--in) * 3.5);
	}
	.transition {
		text-align: right;
		text-transform: uppercase;
	}
	.caret {
		display: inline-block;
		width: 2px;
		height: 1em;
		margin-left: 1px;
		vertical-align: text-bottom;
		background: var(--ink);
		animation: blink 1.1s steps(1) infinite;
	}
	@keyframes blink {
		50% {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.caret {
			animation: none;
		}
	}

	/* ---------- Phones: element bar instead of Tab and Enter ---------- */
	.element-bar {
		display: none;
		gap: 0.375rem;
		overflow-x: auto;
		padding: 0.5rem 0.75rem calc(0.5rem + env(safe-area-inset-bottom));
		background: var(--surface);
		border-top: 1px solid var(--border);
	}
	@media (max-width: 49.99rem) {
		/* Seven looks don't fit on one line: they scroll sideways, fading at the edge to show there
		   are more. The end padding lets the last look scroll clear of the fade. */
		.switcher ul {
			overflow-x: auto;
			scrollbar-width: none;
			padding-right: 1.5rem;
			mask-image: linear-gradient(to right, #000 calc(100% - 1.5rem), transparent);
		}
		.element-picker,
		.zoom,
		.brand,
		.draft,
		.switcher-summary {
			display: none;
		}
		.element-bar {
			display: flex;
			position: sticky;
			bottom: 0;
		}
	}

	/* Short screens (a phone held sideways): drop the mockup's one-line summary. */
	@media (max-height: 30rem) {
		.switcher-summary {
			display: none;
		}
	}
</style>
