import { createRawSnippet, type Snippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { Preferences } from '../preferences';
import AppShell from './AppShell.svelte';
import SettingsMenu from './SettingsMenu.svelte';
import { PREFERENCES, PreferenceStore } from './preferences.svelte';

const html = document.documentElement;
const DEFAULTS: Preferences = {
	look: 'typewriter',
	theme: 'system',
	navigator: 'open',
	details: 'open'
};
const text = (value: string) => createRawSnippet(() => ({ render: () => `<span>${value}</span>` }));

/** Forget every cookie and `<html>` attribute a test set. */
function reset() {
	for (const name of ['look', 'theme', 'panel-navigator', 'panel-details'])
		document.cookie = `${name}=; Path=/; Max-Age=0`;
	html.dataset.look = 'typewriter';
	delete html.dataset.theme;
}

async function deviceTheme(theme: 'light' | 'dark') {
	await cdp().send('Emulation.setEmulatedMedia', {
		features: [{ name: 'prefers-color-scheme', value: theme }]
	});
}

beforeEach(reset);
afterEach(async () => {
	reset();
	await deviceTheme('light');
	await page.viewport(1440, 900);
});

describe('PreferenceStore', () => {
	it('saves each choice in its cookie, and puts the look and theme on <html>', () => {
		const store = new PreferenceStore(DEFAULTS);
		store.set('look', 'noir');
		store.set('theme', 'dark');
		store.set('navigator', 'closed');
		expect(store.look).toBe('noir');
		expect(html.dataset.look).toBe('noir');
		expect(html.dataset.theme).toBe('dark');
		expect(document.cookie).toContain('look=noir');
		expect(document.cookie).toContain('theme=dark');
		expect(document.cookie).toContain('panel-navigator=closed');
		store.set('theme', 'system');
		expect(html.dataset.theme).toBeUndefined();
		expect(document.cookie).toContain('theme=system');
	});

	it("signed in, also saves the look to the writer's account, and only the look", async () => {
		const fetch = vi.fn(async () => new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetch);
		try {
			const store = new PreferenceStore(DEFAULTS, { account: true });
			store.set('theme', 'dark');
			store.set('look', 'studio');
			expect(fetch).toHaveBeenCalledOnce();
			const [path, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
			expect(path).toBe('/settings/look');
			expect(init.method).toBe('POST');
			expect(String(init.body)).toBe('look=studio');
			expect(document.cookie).toContain('look=studio');
			// Offline, the save fails quietly; the cookie keeps the look on this device.
			fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
			store.set('look', 'noir');
			await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
			expect(document.cookie).toContain('look=noir');
		} finally {
			vi.unstubAllGlobals();
		}
	});

	// Found in review (PR #45): arrowing through the looks sent a save for each at once, and on the
	// server they could finish in any order, leaving a look passed over saved to the account.
	it('saves one look at a time, and only the latest once a save is done', async () => {
		const finish: (() => void)[] = [];
		const fetch = vi.fn(
			() =>
				new Promise<Response>((resolve) =>
					finish.push(() => resolve(new Response(null, { status: 204 })))
				)
		);
		vi.stubGlobal('fetch', fetch);
		const sent = () =>
			(fetch.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => String(init.body));
		try {
			const store = new PreferenceStore(DEFAULTS, { account: true });
			for (const look of ['studio', 'minimal', 'library', 'noir']) store.set('look', look);
			expect(sent()).toEqual(['look=studio']);
			finish.shift()!();
			await vi.waitFor(() => expect(sent()).toEqual(['look=studio', 'look=noir']));
			finish.shift()!();
			// Settled: the next choice is sent straight away.
			await vi.waitFor(async () => {
				store.set('look', 'midnight');
				expect(sent()).toEqual(['look=studio', 'look=noir', 'look=midnight']);
			});
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('signed out, keeps the look on the device only', () => {
		const fetch = vi.fn();
		vi.stubGlobal('fetch', fetch);
		try {
			new PreferenceStore(DEFAULTS).set('look', 'studio');
			expect(fetch).not.toHaveBeenCalled();
		} finally {
			vi.unstubAllGlobals();
		}
	});
});

describe('SettingsMenu', () => {
	function renderMenu(theme: Preferences['theme'] = 'system') {
		const onlook = vi.fn();
		const ontheme = vi.fn();
		render(SettingsMenu, { look: 'studio', theme, onlook, ontheme });
		const button = page.getByRole('button', { name: 'Settings' });
		return { onlook, ontheme, button };
	}

	it('opens on the chosen look, and applies a choice as soon as it is made', async () => {
		const { onlook, ontheme, button } = renderMenu();
		await expect.element(button).toHaveAttribute('aria-expanded', 'false');
		await expect
			.element(page.getByRole('radio', { name: 'Studio', includeHidden: true }))
			.not.toBeVisible();
		await button.click();
		await expect.element(button).toHaveAttribute('aria-expanded', 'true');
		const studio = page.getByRole('radio', { name: 'Studio' });
		await expect.element(studio).toBeChecked();
		await expect.element(studio).toHaveFocus();
		await expect.element(page.getByRole('radio', { name: 'System' })).toBeChecked();
		// Arrow keys move through the looks, choosing each.
		await userEvent.keyboard('{ArrowDown}');
		expect(onlook).toHaveBeenLastCalledWith('minimal');
		await page.getByRole('radio', { name: 'Dark' }).click();
		expect(ontheme).toHaveBeenLastCalledWith('dark');
		// The button closes it again.
		await button.click();
		await expect.element(button).toHaveAttribute('aria-expanded', 'false');
	});

	it('shows each look’s swatches in the chosen theme, or the device’s', async () => {
		renderMenu('light');
		const swatches = document.querySelector('[data-look="noir"].swatches');
		expect(swatches?.getAttribute('data-theme')).toBe('light');
		document.body.innerHTML = '';
		renderMenu('system');
		expect(document.querySelector('[data-look="noir"].swatches')?.hasAttribute('data-theme')).toBe(
			false
		);
	});

	it('closes with Escape and gives focus back to its button', async () => {
		const { button } = renderMenu();
		await userEvent.keyboard('{Escape}');
		await button.click();
		await userEvent.keyboard('{a}');
		await expect.element(button).toHaveAttribute('aria-expanded', 'true');
		await userEvent.keyboard('{Escape}');
		await expect.element(button).toHaveAttribute('aria-expanded', 'false');
		await expect.element(button).toHaveFocus();
	});

	it('closes when focus or a click leaves it, but not for a click inside', async () => {
		const outside = document.createElement('button');
		outside.textContent = 'Outside';
		document.body.append(outside);
		const { button } = renderMenu();
		await outside.click();
		await button.click();
		// A click on the menu's background, and focus going nowhere, keep it open.
		await page.getByRole('group', { name: 'Look' }).click({ position: { x: 4, y: 4 } });
		(document.activeElement as HTMLElement).blur();
		await expect.element(button).toHaveAttribute('aria-expanded', 'true');
		// Tabbing out closes it.
		await page.getByRole('radio', { name: 'Studio' }).click();
		outside.focus();
		await expect.element(button).toHaveAttribute('aria-expanded', 'false');
		// So does a click elsewhere.
		await button.click();
		await page.getByRole('button', { name: 'Outside' }).click();
		await expect.element(button).toHaveAttribute('aria-expanded', 'false');
		outside.remove();
	});
});

describe('AppShell', () => {
	type ShellProps = {
		look?: string;
		onlookchange?: (look: string) => void;
		banner?: Snippet<[boolean]>;
		tools?: Snippet<[boolean]>;
		bottom?: Snippet<[boolean]>;
		navigator?: undefined;
		details?: undefined;
	};
	function renderShell(preferences: Partial<Preferences> = {}, props: ShellProps = {}) {
		const store = new PreferenceStore({ ...DEFAULTS, ...preferences });
		// The navigator holds a link that closes its drawer without taking focus back.
		const navigator = createRawSnippet<[(options?: { returnFocus?: boolean }) => void]>(
			(close) => ({
				render: () => '<a href="#top">Scene 1</a>',
				setup(link) {
					link.addEventListener('click', () => close()({ returnFocus: false }));
				}
			})
		);
		render(AppShell, {
			props: {
				title: text('Low Tide'),
				navigator,
				details: text('Scene details'),
				children: text('The script'),
				...props
			},
			context: new Map([[PREFERENCES, store]])
		});
		return store;
	}
	const shell = () => document.querySelector<HTMLElement>('[data-testid="app-shell"]')!;
	const navButton = page.getByRole('button', { name: 'Navigator' });
	const detailsButton = page.getByRole('button', { name: 'Details' });
	const navigator = page.getByRole('complementary', { name: 'Navigator', includeHidden: true });
	const details = page.getByRole('complementary', { name: 'Details', includeHidden: true });

	it('on a desktop, shows both panels and remembers which are collapsed', async () => {
		const store = renderShell();
		await expect.element(page.getByText('The script')).toBeVisible();
		await expect.element(navigator).toBeVisible();
		await expect.element(details).toBeVisible();
		expect(shell().dataset.layout).toBe('wide');
		await navButton.click();
		await expect.element(navigator).not.toBeVisible();
		await expect.element(navButton).toHaveAttribute('aria-expanded', 'false');
		expect(store.navigator).toBe('closed');
		await detailsButton.click();
		await expect.element(details).not.toBeVisible();
		expect(store.details).toBe('closed');
		await navButton.click();
		await detailsButton.click();
		expect(store.navigator).toBe('open');
		expect(store.details).toBe('open');
	});

	it('leaves out the side panels and their buttons for a page without them', async () => {
		renderShell({}, { navigator: undefined, details: undefined });
		await expect.element(page.getByText('The script')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Settings' })).toBeVisible();
		await expect.element(navButton).not.toBeInTheDocument();
		await expect.element(detailsButton).not.toBeInTheDocument();
		expect(document.querySelectorAll('aside')).toHaveLength(0);
	});

	it('draws collapsed panels as they were left', async () => {
		renderShell({ navigator: 'closed', details: 'closed' });
		await expect.element(navigator).not.toBeVisible();
		await expect.element(details).not.toBeVisible();
	});

	it('in a medium window, opens the details panel as a drawer', async () => {
		await page.viewport(1000, 800);
		renderShell();
		await expect.poll(() => shell().dataset.layout).toBe('medium');
		await expect.element(navigator).toBeVisible();
		await expect.element(details).not.toBeVisible();
		await detailsButton.click();
		await expect.element(details).toBeVisible();
		await expect.element(details).toHaveFocus();
		await expect.element(page.getByRole('main')).toHaveAttribute('inert');
		// The title too, which can hold links and buttons (the editor's project menu).
		expect(page.getByText('Low Tide').element().closest('.title')).toHaveAttribute('inert');
		await detailsButton.click();
		expect(page.getByText('Low Tide').element().closest('.title')).not.toHaveAttribute('inert');
		await expect.element(details).not.toBeVisible();
		await expect.element(detailsButton).toHaveFocus();
		// The navigator still collapses in place.
		await navButton.click();
		await expect.element(navigator).not.toBeVisible();
	});

	it('on a phone, opens one drawer at a time, closed by Escape, the backdrop or a link', async () => {
		await page.viewport(390, 844);
		renderShell();
		await expect.poll(() => shell().dataset.layout).toBe('narrow');
		await expect.element(navigator).not.toBeVisible();
		await navButton.click();
		await expect.element(navigator).toBeVisible();
		await expect.element(navigator).toHaveFocus();
		await detailsButton.click();
		await expect.element(details).toBeVisible();
		await expect.element(navigator).not.toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.element(details).not.toBeVisible();
		await navButton.click();
		await navButton.click();
		await expect.element(navigator).not.toBeVisible();
		await navButton.click();
		// The strip of backdrop beside the drawer.
		await page.getByRole('button', { name: 'Close panel' }).click({ position: { x: 380, y: 5 } });
		await expect.element(navigator).not.toBeVisible();
		await expect.element(navButton).toHaveFocus();
		// A link in the navigator closes the drawer and leaves focus to the page.
		await navButton.click();
		await page.getByRole('link', { name: 'Scene 1' }).click();
		await expect.element(navigator).not.toBeVisible();
		await expect.element(navButton).not.toHaveFocus();
	});

	it('closes an open drawer when the window changes size', async () => {
		await page.viewport(390, 844);
		renderShell();
		await navButton.click();
		await expect.element(navigator).toBeVisible();
		await page.viewport(1440, 900);
		await expect.poll(() => shell().dataset.layout).toBe('wide');
		await expect.element(page.getByRole('button', { name: 'Close panel' })).not.toBeInTheDocument();
	});

	it('follows the device theme until the toggle chooses one', async () => {
		await deviceTheme('dark');
		const store = renderShell();
		const toggle = page.getByTestId('theme-toggle');
		await expect.element(toggle).toHaveAccessibleName('Switch to light theme');
		expect(shell().hasAttribute('data-theme')).toBe(false);
		await deviceTheme('light');
		await expect.element(toggle).toHaveAccessibleName('Switch to dark theme');
		await toggle.click();
		expect(store.theme).toBe('dark');
		expect(shell().dataset.theme).toBe('dark');
		await expect.element(toggle).toHaveAccessibleName('Switch to light theme');
		await toggle.click();
		expect(store.theme).toBe('light');
	});

	it('takes the look and theme from Settings, and tells the page', async () => {
		const onlookchange = vi.fn();
		const store = renderShell({}, { onlookchange });
		expect(shell().dataset.look).toBe('typewriter');
		await page.getByRole('button', { name: 'Settings' }).click();
		await page.getByRole('radio', { name: 'Library' }).click();
		expect(store.look).toBe('library');
		expect(shell().dataset.look).toBe('library');
		expect(html.dataset.look).toBe('library');
		expect(onlookchange).toHaveBeenCalledWith('library');
		await page.getByRole('radio', { name: 'Light' }).click();
		expect(store.theme).toBe('light');
	});

	it('can show a fixed look, and works without a page listening for looks', async () => {
		const store = renderShell({}, { look: 'midnight' });
		expect(shell().dataset.look).toBe('midnight');
		await page.getByRole('button', { name: 'Settings' }).click();
		await expect.element(page.getByRole('radio', { name: 'Midnight' })).toBeChecked();
		await page.getByRole('radio', { name: 'Noir' }).click();
		expect(store.look).toBe('noir');
	});

	it('draws the banner, tools and bottom bar, told when a drawer is open', async () => {
		await page.viewport(390, 844);
		const flag = (name: string) =>
			createRawSnippet<[boolean]>((drawerOpen) => ({
				render: () => `<p>${name} ${drawerOpen() ? 'inert' : 'live'}</p>`
			}));
		renderShell({}, { banner: flag('Banner'), tools: flag('Tools'), bottom: flag('Bottom') });
		for (const name of ['Banner', 'Tools', 'Bottom'])
			await expect.element(page.getByText(`${name} live`)).toBeVisible();
	});
});

describe('the Help menu and keyboard shortcuts (story 2.4)', () => {
	function renderShell() {
		render(AppShell, {
			props: {
				title: text('Low Tide'),
				details: text('Scene details'),
				children: text('The script')
			},
			context: new Map([[PREFERENCES, new PreferenceStore(DEFAULTS)]])
		});
	}
	const help = page.getByRole('button', { name: 'Help' });
	const sheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	const close = page.getByRole('button', { name: 'Close' });

	it('opens the cheat sheet from the Help menu, and closes it with Close', async () => {
		renderShell();
		await help.click();
		await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
		await expect.element(sheet).toBeVisible();
		await expect.element(close).toHaveFocus();
		const titles = [...sheet.element().querySelectorAll('h3')].map((h) => h.textContent);
		expect(titles).toEqual([
			'Change the element',
			'New lines',
			'Style',
			'Undo',
			'Leaving and help'
		]);
		// The feature screenplay's keys, as this device (not a Mac) has them.
		const first = sheet.element().querySelector('.row')!;
		expect(first.querySelector('dt')!.textContent!.trim()).toBe('Ctrl+1');
		expect(first.querySelector('dd')!.textContent).toBe('Scene heading');
		const leave = [...sheet.element().querySelectorAll('.row')].find(
			(row) => row.querySelector('dd')!.textContent === 'Leave the script'
		)!;
		expect(leave.querySelector('dt')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
			'Esc, then Tab'
		);
		// Under the undo keys, what undo takes back (story 2.8).
		expect(sheet.element().querySelector('.note')!.textContent).toMatch(/only your own changes/);

		await close.click();
		await expect.element(sheet).not.toBeInTheDocument();
		await expect.element(help).toHaveFocus();
	});

	it('opens with ? outside text and closes with Escape', async () => {
		renderShell();
		(document.activeElement as HTMLElement | null)?.blur();
		await userEvent.keyboard('?');
		await expect.element(sheet).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.element(sheet).not.toBeInTheDocument();
	});

	it('opens for a key sent to the window itself', async () => {
		renderShell();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' }));
		await expect.element(sheet).toBeVisible();
	});

	it('types ? in a text field, where Ctrl + / opens it', async () => {
		renderShell();
		const field = document.body.appendChild(document.createElement('input'));
		onTestFinished(() => field.remove());
		field.setAttribute('aria-label', 'Field');
		await page.getByRole('textbox', { name: 'Field' }).click();
		await userEvent.keyboard('?');
		expect(field.value).toBe('?');
		await expect.element(sheet).not.toBeInTheDocument();
		await userEvent.keyboard('{Control>}/{/Control}');
		await expect.element(sheet).toBeVisible();
	});

	// Settings' looks are radio buttons, which ? doesn't type into (code review).
	it('opens with ? from a radio button', async () => {
		renderShell();
		await page.getByRole('button', { name: 'Settings' }).click();
		await expect.element(page.getByRole('radio', { name: 'Typewriter' })).toHaveFocus();
		await userEvent.keyboard('?');
		await expect.element(sheet).toBeVisible();
	});

	it('leaves a key another handler has taken, and other keys', async () => {
		renderShell();
		const taker = (event: KeyboardEvent) => event.preventDefault();
		document.body.addEventListener('keydown', taker);
		onTestFinished(() => document.body.removeEventListener('keydown', taker));
		(document.activeElement as HTMLElement | null)?.blur();
		await userEvent.keyboard('?');
		document.body.removeEventListener('keydown', taker);
		await userEvent.keyboard('a');
		await expect.element(sheet).not.toBeInTheDocument();
	});

	it('doesn’t open over another dialog, or while a drawer is open', async () => {
		renderShell();
		const other = document.body.appendChild(document.createElement('dialog'));
		onTestFinished(() => other.remove());
		other.innerHTML = '<button>Inside</button>';
		other.showModal();
		await userEvent.keyboard('?');
		await expect.element(sheet).not.toBeInTheDocument();
		other.close();

		// On a phone, with the details drawer open, the Help menu is inert.
		await page.viewport(390, 844);
		await page.getByRole('button', { name: 'Details' }).click();
		await userEvent.keyboard('?');
		await expect.element(sheet).not.toBeInTheDocument();
	});
});
