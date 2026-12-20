<script lang="ts" module>
	/** Wide: all three panes. Medium: the details panel is a drawer. Narrow (phones): both are. */
	export type Layout = 'wide' | 'medium' | 'narrow';
</script>

<script lang="ts">
	import { onMount, tick, type Snippet } from 'svelte';
	import IconButton from '../components/IconButton.svelte';
	import { isApple, opensShortcuts } from '../editor/shortcuts.ts';
	import type { ScriptType } from '../script-type-schema.ts';
	import { SCRIPT_TYPES } from '../script-types.ts';
	import HelpMenu from './HelpMenu.svelte';
	import SettingsMenu from './SettingsMenu.svelte';
	import { getPreferences } from './preferences.svelte.ts';

	// The app's frame (story 1.1): a top bar, the navigator on the left, the workspace, and the
	// details panel on the right. Pages without side panels (the project list) leave them out. On a desktop the side panels collapse, and the writer finds them as
	// they left them. In narrower windows they become drawers that open over the workspace. The top
	// bar holds the Settings menu (look and theme), a quick light/dark toggle, and the Help menu
	// with the keyboard shortcuts (story 2.4), which ? and Ctrl or ⌘ + / open too.
	type Props = {
		/** Draws this page in a fixed look instead of the writer's (the sandbox mockups). */
		look?: string;
		/** Called after the writer chooses a look in Settings. */
		onlookchange?: (look: string) => void;
		/** The layout in use, for pages that adapt to it. */
		layout?: Layout;
		/** Above the top bar. Given whether a drawer is open, when it should be inert. */
		banner?: Snippet<[boolean]>;
		/** The top bar's title. */
		title: Snippet;
		/** The top bar's page-specific controls. Given whether a drawer is open. */
		tools?: Snippet<[boolean]>;
		/**
		 * The navigator's contents. Given a function that closes an open drawer. Without it the page
		 * has no navigator, and no button for it (the project list).
		 */
		navigator?: Snippet<[(options?: { returnFocus?: boolean }) => void]>;
		/** The details panel's contents. Without it, no details panel or button. */
		details?: Snippet;
		/** The workspace's contents. */
		children: Snippet;
		/** Below the workspace, such as the phone element bar. Given whether a drawer is open. */
		bottom?: Snippet<[boolean]>;
		/** The script type the keyboard shortcuts are listed for: the project's, on its page. */
		scriptType?: ScriptType;
	};
	let {
		look: fixedLook,
		onlookchange,
		layout = $bindable('wide'),
		banner,
		title,
		tools,
		navigator,
		details,
		children,
		bottom,
		scriptType = SCRIPT_TYPES[0]!
	}: Props = $props();

	const preferences = getPreferences();
	const look = $derived(fixedLook ?? preferences.look);
	const chosenTheme = $derived(preferences.theme === 'system' ? undefined : preferences.theme);

	// The page is drawn on the server before the device's theme and width are known. Until it runs,
	// looks.css follows the device and CSS hides the panels at the narrower sizes, so the first paint
	// is right.
	type Theme = 'light' | 'dark';
	let ready = $state(false);
	let device = $state<Theme>('dark');
	const theme = $derived(chosenTheme ?? (ready ? device : undefined));

	let navDrawer = $state(false);
	let detailsDrawer = $state(false);
	const navIsDrawer = $derived(layout === 'narrow');
	const detailsIsDrawer = $derived(layout !== 'wide');
	const navShown = $derived(navIsDrawer ? navDrawer : preferences.navigator === 'open');
	const detailsShown = $derived(detailsIsDrawer ? detailsDrawer : preferences.details === 'open');
	const drawerOpen = $derived((navIsDrawer && navDrawer) || (detailsIsDrawer && detailsDrawer));

	// Keys are shown as on a Mac once the device is known; Ctrl until then.
	let apple = $state(false);
	let shortcuts = $state(false);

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
		};
		updateTheme();
		updateLayout();
		apple = isApple(window.navigator.platform);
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
	const flip = (state: 'open' | 'closed') => (state === 'open' ? 'closed' : 'open');
	function toggleNav() {
		if (!navIsDrawer) preferences.set('navigator', flip(preferences.navigator));
		else if (navDrawer) closeDrawers();
		else openDrawer('nav');
	}
	function toggleDetails() {
		if (!detailsIsDrawer) preferences.set('details', flip(preferences.details));
		else if (detailsDrawer) closeDrawers();
		else openDrawer('details');
	}
	// Fields that ? types into. Radio buttons, checkboxes and buttons don't (code review).
	const TYPED =
		'textarea, select, input:not([type=radio], [type=checkbox], [type=button], [type=submit], ' +
		'[type=reset], [type=range], [type=color], [type=file], [type=image])';
	/** Whether typing there writes text, where ? is a question mark. */
	function inText(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		return target.isContentEditable || target.matches(TYPED);
	}
	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') closeDrawers();
		// Not over another dialog, such as Rename, or over itself, nor while a drawer makes the
		// Help menu inert.
		else if (
			!event.defaultPrevented &&
			!drawerOpen &&
			!document.querySelector('dialog[open]') &&
			opensShortcuts(event, apple, inText(event.target))
		) {
			event.preventDefault();
			shortcuts = true;
		}
	}
	function chooseLook(next: string) {
		preferences.set('look', next);
		onlookchange?.(next);
	}
</script>

<svelte:window {onkeydown} />

<div
	class="app-shell"
	class:ready
	data-look={look}
	data-theme={chosenTheme}
	data-layout={ready ? layout : undefined}
	data-testid="app-shell"
>
	{@render banner?.(drawerOpen)}

	<header class="topbar">
		{#if navigator}
			<IconButton
				label="Navigator"
				icon="navigator"
				aria-expanded={navShown}
				aria-controls="navigator"
				onclick={toggleNav}
			/>
		{/if}
		<!-- While a drawer is open only the two panel buttons stay usable up here. -->
		<div class="title" inert={drawerOpen}>{@render title()}</div>
		{@render tools?.(drawerOpen)}
		<div class="contents" inert={drawerOpen}>
			<SettingsMenu
				{look}
				theme={preferences.theme}
				onlook={chooseLook}
				ontheme={(next) => preferences.set('theme', next)}
			/>
		</div>
		<div class="contents" inert={drawerOpen}>
			<HelpMenu type={scriptType} {apple} bind:shortcuts />
		</div>
		<IconButton
			label={theme === undefined
				? 'Switch theme'
				: theme === 'dark'
					? 'Switch to light theme'
					: 'Switch to dark theme'}
			icon={theme === 'dark' ? 'sun' : 'moon'}
			data-testid="theme-toggle"
			inert={drawerOpen}
			onclick={() => preferences.set('theme', theme === 'dark' ? 'light' : 'dark')}
		/>
		{#if details}
			<IconButton
				label="Details"
				icon="details"
				aria-expanded={detailsShown}
				aria-controls="details"
				onclick={toggleDetails}
			/>
		{/if}
	</header>

	<div class="body">
		{#if navigator}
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
				{@render navigator(closeDrawers)}
			</aside>
		{/if}

		<!-- The workspace scrolls on its own, so keyboard users need to be able to focus it to scroll
		     (WCAG 2.1.1). In the editor the script itself takes focus. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<main class="workspace" inert={drawerOpen} tabindex="0">
			{@render children()}
		</main>

		{#if details}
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
				{@render details()}
			</aside>
		{/if}

		{#if drawerOpen}
			<button class="backdrop" type="button" aria-label="Close panel" onclick={() => closeDrawers()}
			></button>
		{/if}
	</div>

	{@render bottom?.(drawerOpen)}
</div>

<style>
	/* The shell fills the rest of the window below the SANDBOX badge, and the workspace scrolls
	   inside it, so the drawers and anything below the workspace stay in view however far down the
	   page the writer is. */
	.app-shell {
		display: flex;
		flex: 1 0 0;
		flex-direction: column;
		min-height: 0;
		background: var(--workspace);
		color: var(--text);
	}

	.topbar {
		/* The Settings menu lines up with this box's right edge on phones. */
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.5rem 0.75rem;
		background: var(--surface);
		border-bottom: 1px solid var(--border);
		/* The look's accent along the top edge. */
		box-shadow: inset 0 3px 0 var(--accent);
	}
	.title {
		display: flex;
		align-items: baseline;
		gap: 0.625rem;
		min-width: 0;
		margin-right: auto;
	}
	.contents {
		display: contents;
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
	.panel:focus:not(:focus-visible) {
		outline: none;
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
	@media (max-width: 74.99rem) {
		.app-shell:not(.ready) .details {
			display: none;
		}
	}
	@media (max-width: 49.99rem) {
		.app-shell:not(.ready) .navigator {
			display: none;
		}
	}
	.drawer {
		position: absolute;
		top: 0;
		bottom: 0;
		z-index: 2;
		width: min(20rem, 85vw);
		box-shadow: var(--shadow-drawer);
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
		background: var(--backdrop);
	}

	.workspace {
		flex: 1;
		min-width: 0;
		overflow: auto;
		padding: 2rem 1.5rem 3rem;
		/* A faint wash of the accent behind the page. */
		background:
			radial-gradient(
				ellipse 80% 22rem at 50% 0,
				color-mix(in srgb, var(--accent) 9%, transparent),
				transparent
			),
			var(--workspace);
	}
	@media (max-width: 49.99rem) {
		.workspace {
			padding: 1rem 0.5rem 1.5rem;
		}
	}
</style>
