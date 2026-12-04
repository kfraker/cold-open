<script lang="ts">
	import '@fontsource/courier-prime/400.css';
	import '@fontsource/courier-prime/700.css';
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { pageTitle } from '#lib';
	import { MOCKUP_STYLES, paletteCss } from '#lib/design/mockup-styles.ts';
	import type { ResolvedPathname } from '$app/types';
	import type { PageProps } from './$types';

	// A static mockup of the editor for story 0.10: nothing here saves or edits. It shows the three
	// panes, the script page and the phone drawers in one look, so the owner can compare looks.
	// Every look shares this one layout; a look only changes the colours.

	let { data }: PageProps = $props();
	const style = $derived(data.style);

	// The theme is the one in ?theme= if there is one, otherwise the device's. The page is drawn
	// on the server before the device setting is known, so the head style below follows the device
	// in CSS: the first paint is right, and only an explicit choice is set inline.
	type Theme = 'light' | 'dark';
	const asTheme = (value: string | null): Theme | null =>
		value === 'light' || value === 'dark' ? value : null;
	// Read from the address every time, so Back and Forward (including over a #scene) always draw
	// the theme the address shows.
	const chosen = $derived(asTheme(page.url.searchParams.get('theme')));
	let device = $state<Theme>('dark');
	const theme = $derived(chosen ?? device);
	const deviceCss = $derived(
		`<style>.app[data-style='${style.id}']{${paletteCss(style.dark)}}` +
			`@media (prefers-color-scheme: light){.app[data-style='${style.id}']{${paletteCss(style.light)}}}</style>`
	);

	// Wide: all three panes. Medium: the details panel becomes a drawer. Narrow (phones): both do.
	// Until the page runs, CSS hides the panels at the narrower sizes so phones don't flash the
	// desktop layout.
	type Layout = 'wide' | 'medium' | 'narrow';
	let ready = $state(false);
	let layout = $state<Layout>('wide');
	let navCollapsed = $state(false);
	let detailsCollapsed = $state(false);
	let navDrawer = $state(false);
	let detailsDrawer = $state(false);

	const navIsDrawer = $derived(layout === 'narrow');
	const detailsIsDrawer = $derived(layout !== 'wide');
	const navShown = $derived(navIsDrawer ? navDrawer : !navCollapsed);
	const detailsShown = $derived(detailsIsDrawer ? detailsDrawer : !detailsCollapsed);
	const drawerOpen = $derived((navIsDrawer && navDrawer) || (detailsIsDrawer && detailsDrawer));

	let navPanel = $state<HTMLElement>();
	let detailsPanel = $state<HTMLElement>();
	let opener: HTMLElement | null = null;

	onMount(() => {
		const light = matchMedia('(prefers-color-scheme: light)');
		const medium = matchMedia('(max-width: 74.99rem)');
		const narrow = matchMedia('(max-width: 49.99rem)');
		// A theme change leaves the drawers alone; a layout change closes them.
		const updateTheme = () => (device = light.matches ? 'light' : 'dark');
		const updateLayout = () => {
			closeDrawers();
			layout = narrow.matches ? 'narrow' : medium.matches ? 'medium' : 'wide';
			// Phones hide the zoom control, so a zoom set in a wider window can't stay stuck on.
			if (layout === 'narrow') zoom = null;
		};
		updateTheme();
		updateLayout();
		ready = true;
		light.addEventListener('change', updateTheme);
		for (const query of [medium, narrow]) query.addEventListener('change', updateLayout);
		return () => {
			light.removeEventListener('change', updateTheme);
			for (const query of [medium, narrow]) query.removeEventListener('change', updateLayout);
		};
	});

	// A drawer takes focus when it opens and gives it back to its button when it closes; the page
	// behind it is inert meanwhile.
	async function openDrawer(panel: 'nav' | 'details') {
		// The panel's own toggle (Safari doesn't focus a button when it's clicked).
		opener = document.querySelector(
			`[aria-controls="${panel === 'nav' ? 'navigator' : 'details'}"]`
		);
		navDrawer = panel === 'nav';
		detailsDrawer = panel === 'details';
		await tick();
		(panel === 'nav' ? navPanel : detailsPanel)?.focus();
	}
	function closeDrawers({ returnFocus = true } = {}) {
		if (!drawerOpen) return;
		navDrawer = false;
		detailsDrawer = false;
		if (returnFocus) opener?.focus();
		opener = null;
	}
	// A scene link moves focus to the scene, not back to the Navigator button. A click that opens
	// the link in a new tab or window leaves this one alone.
	async function goToScene(event: MouseEvent, n: number) {
		if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
		closeDrawers({ returnFocus: false });
		await tick();
		const scene = document.getElementById(`scene-${n}`);
		scene?.setAttribute('tabindex', '-1');
		scene?.focus();
	}
	function toggleNav() {
		if (!navIsDrawer) navCollapsed = !navCollapsed;
		else if (navDrawer) closeDrawers();
		else openDrawer('nav');
	}
	function toggleDetails() {
		if (!detailsIsDrawer) detailsCollapsed = !detailsCollapsed;
		else if (detailsDrawer) closeDrawers();
		else openDrawer('details');
	}

	// The theme goes in the URL, so a reload keeps it, and the look links carry it too. Only an
	// explicit choice is carried: before the page runs, the device's theme isn't known here.
	const themeQuery = $derived(chosen ? `?theme=${chosen}` : '');
	// A real navigation that replaces this history entry, so the address, the page and Back agree.
	function setTheme(next: Theme) {
		// The path comes from resolve(); the lint rule can't see that through the query and hash.
		const path = resolve('/mockups/[style]', { style: style.id });
		goto(`${path}?theme=${next}${page.url.hash}` as ResolvedPathname, {
			replace: true,
			reset: false
		});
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
	<!-- Built only from the palettes in mockup-styles.ts, never from user input. -->
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html deviceCss}
</svelte:head>

<svelte:window onkeydown={(e) => e.key === 'Escape' && closeDrawers()} />

<div
	class="app"
	data-style={style.id}
	class:ready
	data-theme={chosen ?? (ready ? device : undefined)}
	data-testid="mockup"
	style={chosen ? paletteCss(style[chosen]) : undefined}
>
	<nav class="switcher" aria-label="Mockups" inert={drawerOpen}>
		<span class="switcher-label">Design mockup</span>
		<ul>
			{#each MOCKUP_STYLES as other (other.id)}
				<li>
					<a
						href="{resolve('/mockups/[style]', { style: other.id })}{themeQuery}"
						aria-current={other.id === style.id ? 'page' : undefined}>{other.name}</a
					>
				</li>
			{/each}
		</ul>
		<p class="switcher-summary">{style.summary}</p>
	</nav>

	<header class="topbar">
		<button
			class="icon-button"
			type="button"
			aria-label="Navigator"
			aria-expanded={navShown}
			aria-controls="navigator"
			onclick={toggleNav}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true"
				><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg
			>
		</button>
		<div class="title">
			<span class="brand">Cold Open</span>
			<h1>Low Tide</h1>
			<span class="draft">Second draft</span>
		</div>
		<p class="status" data-testid="save-status"><span class="dot"></span>Saved</p>
		<!-- While a drawer is open only the two panel buttons stay usable up here. -->
		<label class="element-picker" inert={drawerOpen}>
			<span class="label">Element</span>
			<select bind:value={element}>
				{#each ELEMENTS as name (name)}<option>{name}</option>{/each}
			</select>
		</label>
		<div class="zoom" role="group" aria-label="Zoom" inert={drawerOpen}>
			<button
				class="icon-button"
				type="button"
				aria-label="Zoom out"
				disabled={zoomOutTo === undefined}
				onclick={() => setZoom(zoomOutTo ?? zoom)}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
			</button>
			<output class="zoom-level" data-testid="zoom-level">{shownZoom}%</output>
			<span class="visually-hidden" aria-live="polite">{zoomAnnouncement}</span>
			<button
				class="icon-button"
				type="button"
				aria-label="Zoom in"
				disabled={zoomInTo === undefined}
				onclick={() => setZoom(zoomInTo ?? zoom)}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg>
			</button>
			<button
				class="fit"
				type="button"
				aria-pressed={zoom === 'fit'}
				onclick={() => setZoom(zoom === 'fit' ? null : 'fit')}>Fit width</button
			>
		</div>
		<button
			class="icon-button"
			type="button"
			aria-label={!chosen && !ready
				? 'Switch theme'
				: theme === 'dark'
					? 'Switch to light theme'
					: 'Switch to dark theme'}
			data-testid="theme-toggle"
			inert={drawerOpen}
			onclick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
		>
			{#if theme === 'dark'}
				<svg viewBox="0 0 24 24" aria-hidden="true"
					><circle cx="12" cy="12" r="4" /><path
						d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
					/></svg
				>
			{:else}
				<svg viewBox="0 0 24 24" aria-hidden="true"
					><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" /></svg
				>
			{/if}
		</button>
		<button
			class="icon-button"
			type="button"
			aria-label="Details"
			aria-expanded={detailsShown}
			aria-controls="details"
			onclick={toggleDetails}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true"
				><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M15 4v16" /></svg
			>
		</button>
	</header>

	<div class="body">
		<aside
			id="navigator"
			class="panel navigator"
			class:drawer={navIsDrawer}
			hidden={!navShown}
			inert={drawerOpen && !navDrawer}
			tabindex="-1"
			bind:this={navPanel}
			aria-label="Navigator"
		>
			<div class="tabs" role="group" aria-label="Show">
				{#each TABS as name (name)}
					<button type="button" aria-pressed={tab === name} onclick={() => (tab = name)}
						>{name}</button
					>
				{/each}
			</div>
			{#if tab === 'Scenes'}
				<ol class="list">
					{#each SCENES as scene (scene.n)}
						<li>
							{#if ON_PAGE.has(scene.n)}
								<a
									href="#scene-{scene.n}"
									aria-current={scene.n === 14 ? 'location' : undefined}
									onclick={(event) => goToScene(event, scene.n)}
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
		</aside>

		<!-- The workspace scrolls on its own, so keyboard users need to be able to focus it to scroll
		     (WCAG 2.1.1). In the real editor the script itself takes focus. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<main class="workspace" inert={drawerOpen} tabindex="0">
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
		</main>

		<aside
			id="details"
			class="panel details"
			class:drawer={detailsIsDrawer}
			hidden={!detailsShown}
			inert={drawerOpen && !detailsDrawer}
			tabindex="-1"
			bind:this={detailsPanel}
			aria-label="Details"
		>
			<h2>Scene 14</h2>
			<p class="meta">Page 12 · 1⅛ pages · Night</p>
			<section>
				<h3>Synopsis</h3>
				<p>Maren confronts Teddy about the false all-clear. The north beacon goes dark.</p>
			</section>
			<section>
				<h3>In this scene</h3>
				<ul class="chips">
					<li>Maren Okafor</li>
					<li>Teddy Voss</li>
				</ul>
			</section>
			<section>
				<h3>Location</h3>
				<p>Harbor master's office</p>
			</section>
			<section>
				<h3>Note</h3>
				<p class="card">{NOTES[0]}</p>
			</section>
			<button class="primary" type="button">Add note</button>
		</aside>

		{#if drawerOpen}
			<button class="backdrop" type="button" aria-label="Close panel" onclick={() => closeDrawers()}
			></button>
		{/if}
	</div>

	<div class="element-bar" role="group" aria-label="Element" inert={drawerOpen}>
		{#each ELEMENTS as name (name)}
			<button type="button" aria-pressed={element === name} onclick={() => (element = name)}
				>{name}</button
			>
		{/each}
	</div>
</div>

<style>
	/* ---------- Shared structure ---------- */
	/* One layout for every look: the system font, 6px corners, and the accent kept for the things
	   that matter (the current scene, the active tab, the save light, the main button), so each
	   look's colour carries it without changing any shapes. */
	.app {
		--radius: 6px;
		display: flex;
		flex-direction: column;
		/* The app fills the window and the workspace scrolls inside it, so drawers and the phone
		   element bar stay in view however far down the script you are. */
		height: 100dvh;
		background: var(--workspace);
		color: var(--text);
		font:
			0.9375rem/1.45 system-ui,
			-apple-system,
			'Segoe UI',
			Roboto,
			sans-serif;
	}
	.app :global(:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	button,
	select {
		font: inherit;
		color: inherit;
	}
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
		font-size: 0.8125rem;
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

	.topbar {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.5rem 0.75rem;
		background: var(--surface);
		border-bottom: 1px solid var(--border);
		box-shadow: inset 0 3px 0 var(--accent);
	}
	.title {
		display: flex;
		align-items: baseline;
		gap: 0.625rem;
		min-width: 0;
		margin-right: auto;
	}
	.title h1 {
		margin: 0;
		font-size: 1.0625rem;
		font-weight: 650;
		white-space: nowrap;
	}
	.brand,
	.draft {
		color: var(--muted);
		font-size: 0.8125rem;
		white-space: nowrap;
	}
	.status {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		margin: 0;
		color: var(--muted);
		font-size: 0.8125rem;
	}
	.dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: var(--accent);
		box-shadow: 0 0 0.375rem var(--accent);
	}
	.icon-button {
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		border: 1px solid transparent;
		border-radius: var(--radius);
		background: transparent;
		cursor: pointer;
	}
	.icon-button:hover {
		background: var(--raised);
	}
	.icon-button[aria-expanded='true'] {
		border-color: var(--border);
		color: var(--accent);
	}
	.icon-button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.icon-button:disabled:hover {
		background: transparent;
	}
	.zoom {
		display: flex;
		align-items: center;
		gap: 0.125rem;
	}
	.zoom .icon-button {
		width: 2rem;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.zoom-level {
		min-width: 3rem;
		color: var(--muted);
		font-size: 0.8125rem;
		font-variant-numeric: tabular-nums;
		text-align: center;
	}
	.fit {
		margin-left: 0.25rem;
		white-space: nowrap;
		padding: 0.375rem 0.625rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: transparent;
		font-size: 0.8125rem;
		cursor: pointer;
	}
	.fit:hover {
		background: var(--raised);
	}
	.fit[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
	}
	svg {
		width: 1.25rem;
		height: 1.25rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.75;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.element-picker {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.label,
	h3 {
		color: var(--muted);
		font-size: 0.6875rem;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	select {
		padding: 0.375rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--raised);
	}

	.body {
		position: relative;
		display: flex;
		flex: 1;
		min-height: 0;
	}
	.panel {
		flex: none;
		overflow-y: auto;
		background: var(--surface);
	}
	.panel[hidden] {
		display: none;
	}
	.panel:focus:not(:focus-visible),
	.line:focus:not(:focus-visible) {
		outline: none;
	}
	@media (max-width: 74.99rem) {
		.app:not(.ready) .details {
			display: none;
		}
		/* Room for the zoom control in a narrower window: just the script's title, no labels. */
		.brand,
		.draft {
			display: none;
		}
		/* Hidden from sight, still the select's name for screen readers. */
		.element-picker .label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
	@media (max-width: 49.99rem) {
		.app:not(.ready) .navigator {
			display: none;
		}
	}
	.navigator {
		width: 17rem;
		border-right: 1px solid var(--border);
	}
	.details {
		width: 19rem;
		padding: 1rem;
		border-left: 1px solid var(--border);
	}
	.drawer {
		position: absolute;
		top: 0;
		bottom: 0;
		z-index: 2;
		width: min(20rem, 85vw);
		box-shadow: 0 0 2rem rgb(0 0 0 / 0.35);
	}
	.navigator.drawer {
		left: 0;
	}
	.details.drawer {
		right: 0;
	}
	.backdrop {
		position: absolute;
		inset: 0;
		z-index: 1;
		border: 0;
		background: rgb(0 0 0 / 0.4);
	}

	.tabs {
		display: flex;
		gap: 0.25rem;
		padding: 0.625rem;
		border-bottom: 1px solid var(--border);
	}
	.tabs button {
		flex: 1;
		padding: 0.375rem;
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}
	.tabs button[aria-pressed='true'] {
		background: var(--raised);
		box-shadow: inset 0 -2px 0 var(--accent);
		color: var(--text);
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
		font-size: 0.8125rem;
	}
	.note {
		white-space: normal;
		font-size: 0.875rem;
	}
	.count {
		flex: none;
		color: var(--muted);
		font-size: 0.75rem;
	}

	.details h2 {
		margin: 0;
		font-size: 1.125rem;
	}
	.details section {
		margin-top: 1.125rem;
	}
	.details h3 {
		margin: 0 0 0.25rem;
	}
	.details p {
		margin: 0;
	}
	.meta {
		color: var(--muted);
		font-size: 0.8125rem;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
	}
	.chips li {
		padding: 0.125rem 0.625rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--raised);
		font-size: 0.8125rem;
	}
	.card {
		padding: 0.625rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--raised);
	}
	.primary {
		margin-top: 1.25rem;
		padding: 0.5rem 1rem;
		border: 0;
		border-radius: var(--radius);
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
		cursor: pointer;
	}

	/* ---------- The script page: US Letter, 12pt Courier Prime, 6 lines to the inch ---------- */
	.workspace {
		flex: 1;
		min-width: 0;
		overflow: auto;
		/* A faint wash of the accent behind the page. */
		background:
			radial-gradient(
				ellipse 80% 22rem at 50% 0,
				color-mix(in srgb, var(--accent) 9%, transparent),
				transparent
			),
			var(--workspace);
		padding: 2rem 1.5rem 3rem;
	}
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
		box-shadow:
			0 1px 2px rgb(0 0 0 / 0.2),
			0 0.75rem 2.5rem rgb(0 0 0 / 0.25);
		font-family: 'Courier Prime', 'Courier New', Courier, monospace;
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
	.element-bar button {
		flex: none;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--raised);
		font-size: 0.8125rem;
		cursor: pointer;
	}
	.element-bar button[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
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
		.workspace {
			padding: 1rem 0.5rem 1.5rem;
		}
	}

	/* Short screens (a phone held sideways): drop the mockup's one-line summary. */
	@media (max-height: 30rem) {
		.switcher-summary {
			display: none;
		}
	}
</style>
