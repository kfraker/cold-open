import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { Button, Dialog, GoogleButton, Icon, IconButton, Menu, ToggleGroup } from './index';
import { ICONS } from './Icon.svelte';

const text = (value: string) => createRawSnippet(() => ({ render: () => `<span>${value}</span>` }));

describe('Button', () => {
	it('is a plain, outlined button by default that does nothing to a form', async () => {
		const onclick = vi.fn();
		render(Button, { children: text('Fit width'), onclick });
		const button = page.getByRole('button', { name: 'Fit width' });
		await expect.element(button).toHaveAttribute('type', 'button');
		await expect.element(button).toHaveClass('secondary');
		await expect.element(button).toHaveClass('md');
		await expect.element(button).not.toHaveAttribute('aria-pressed');
		await button.click();
		expect(onclick).toHaveBeenCalledOnce();
	});

	it('can be the primary action, small, a pressed toggle, or disabled', async () => {
		render(Button, {
			children: text('Add note'),
			variant: 'primary',
			size: 'sm',
			pressed: true,
			disabled: true
		});
		const button = page.getByRole('button', { name: 'Add note', pressed: true });
		await expect.element(button).toHaveClass('primary');
		await expect.element(button).toHaveClass('sm');
		await expect.element(button).toBeDisabled();
	});
});

describe('GoogleButton', () => {
	it("is a submit button with Google's wording, and its logo hidden from screen readers", async () => {
		render(GoogleButton, {});
		const button = page.getByRole('button', { name: 'Sign in with Google' });
		await expect.element(button).toHaveAttribute('type', 'submit');
		await expect
			.element(button.getByRole('img', { includeHidden: true }))
			.toHaveAttribute('aria-hidden', 'true');
	});

	it('passes other attributes on', async () => {
		render(GoogleButton, { type: 'button', disabled: true });
		const button = page.getByRole('button', { name: 'Sign in with Google' });
		await expect.element(button).toHaveAttribute('type', 'button');
		await expect.element(button).toBeDisabled();
	});
});

describe('a class passed to a button', () => {
	it("adds to the button's own classes instead of replacing them", async () => {
		render(Button, { children: text('Extra'), class: 'extra' });
		const button = page.getByRole('button', { name: 'Extra' });
		await expect.element(button).toHaveClass('extra');
		await expect.element(button).toHaveClass('button');
		render(IconButton, { label: 'Zoom in', icon: 'zoom-in', class: 'extra' });
		const iconButton = page.getByRole('button', { name: 'Zoom in' });
		await expect.element(iconButton).toHaveClass('extra');
		await expect.element(iconButton).toHaveClass('icon-button');
	});
});

describe('IconButton', () => {
	it('is named by its label and shows its icon', async () => {
		const onclick = vi.fn();
		render(IconButton, { label: 'Zoom in', icon: 'zoom-in', onclick });
		const button = page.getByRole('button', { name: 'Zoom in' });
		await expect.element(button).toHaveAttribute('type', 'button');
		await expect.element(button).toHaveClass('md');
		expect(button.element().querySelector('svg')?.dataset.icon).toBe('zoom-in');
		await button.click();
		expect(onclick).toHaveBeenCalledOnce();
	});

	it('passes on its state and other attributes', async () => {
		render(IconButton, {
			label: 'Navigator',
			icon: 'navigator',
			size: 'sm',
			'aria-expanded': true,
			'aria-controls': 'navigator'
		});
		const button = page.getByRole('button', { name: 'Navigator', expanded: true });
		await expect.element(button).toHaveClass('sm');
		await expect.element(button).toHaveAttribute('aria-controls', 'navigator');
	});
});

describe('Icon', () => {
	it('draws every icon, hidden from screen readers', () => {
		for (const name of Object.keys(ICONS) as (keyof typeof ICONS)[]) {
			render(Icon, { name });
			const svg = document.querySelector(`svg[data-icon="${name}"]`);
			expect(svg?.getAttribute('aria-hidden'), name).toBe('true');
			expect(svg?.querySelectorAll('path')).toHaveLength(ICONS[name].length);
		}
	});
});

describe('ToggleGroup', () => {
	const options = ['Scenes', 'Characters', 'Notes'] as const;

	it('is a named group of tabs with the chosen one pressed', async () => {
		render(ToggleGroup, { label: 'Show', options, value: 'Scenes' });
		const group = page.getByRole('group', { name: 'Show' });
		await expect.element(group).toHaveClass('tabs');
		await expect
			.element(group.getByRole('button', { name: 'Scenes' }))
			.toHaveAttribute('aria-pressed', 'true');
		await expect
			.element(group.getByRole('button', { name: 'Notes' }))
			.toHaveAttribute('aria-pressed', 'false');
	});

	it('chooses the button that is clicked', async () => {
		render(ToggleGroup, { label: 'Element', options, value: 'Scenes', variant: 'pills' });
		const group = page.getByRole('group', { name: 'Element' });
		await expect.element(group).toHaveClass('pills');
		await group.getByRole('button', { name: 'Notes' }).click();
		await expect.element(group.getByRole('button', { name: 'Notes', pressed: true })).toBeVisible();
		await expect
			.element(group.getByRole('button', { name: 'Scenes' }))
			.toHaveAttribute('aria-pressed', 'false');
	});
});

describe('Dialog (story 1.7)', () => {
	const field = (html: string) => createRawSnippet(() => ({ render: () => html }));

	it('opens over the page as a named dialog, with focus in its marked field and the text selected', async () => {
		await render(Button, { children: text('Rename') });
		const opener = page.getByRole('button', { name: 'Rename' });
		opener.element().focus();
		const onclose = vi.fn();
		const dialog = await render(Dialog, {
			open: false,
			title: 'Rename project',
			onclose,
			children: field(
				'<div><button type="button">First</button><input aria-label="Title" value="Night Shift" data-autofocus></div>'
			)
		});
		expect(document.querySelector('dialog')!.open).toBe(false);
		expect(document.querySelector('dialog input')).toBeNull();

		await dialog.rerender({ open: true });
		const shown = page.getByRole('dialog', { name: 'Rename project' });
		await expect.element(shown).toBeVisible();
		const title = shown.getByRole('textbox', { name: 'Title' });
		await expect.element(title).toHaveFocus();
		const input = title.element() as HTMLInputElement;
		expect([input.selectionStart, input.selectionEnd]).toEqual([0, 'Night Shift'.length]);

		// Closing it from the page puts focus back where it was, and doesn't count as closing by itself.
		await dialog.rerender({ open: false });
		await expect.element(shown).not.toBeInTheDocument();
		await expect.element(opener).toHaveFocus();
		expect(document.querySelector('dialog input')).toBeNull();
		expect(onclose).not.toHaveBeenCalled();
	});

	it('says when it closes by itself, with Escape', async () => {
		const onclose = vi.fn();
		await render(Dialog, {
			open: true,
			title: 'Rename project',
			onclose,
			children: field('<button type="button">Cancel</button>')
		});
		// Without a marked field, the browser chooses where focus starts.
		await expect.element(page.getByRole('button', { name: 'Cancel' })).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		expect(onclose).toHaveBeenCalledOnce();
	});

	it('stays open when opened again straight after closing (CI, PR #53)', async () => {
		// The browser says a dialog has closed a moment later. That late word mustn't close it again
		// if it has opened since, as it did when a quick Enter, Enter reopened Rename.
		const onclose = vi.fn();
		const dialog = await render(Dialog, {
			open: true,
			title: 'Rename project',
			onclose,
			children: field('<button type="button">Cancel</button>')
		});
		await dialog.rerender({ open: false });
		await dialog.rerender({ open: true });
		await new Promise((done) => setTimeout(done, 50));
		await expect.element(page.getByRole('dialog', { name: 'Rename project' })).toBeVisible();
		expect(document.querySelector('dialog')!.open).toBe(true);
		expect(onclose).not.toHaveBeenCalled();
	});

	it('stays open on Escape while busy, and says so (review, PR #53)', async () => {
		const onclose = vi.fn();
		const dialog = await render(Dialog, {
			open: true,
			title: 'Delete “Pilot”?',
			onclose,
			busy: true,
			children: field('<button type="button">Cancel</button>')
		});
		const shown = page.getByRole('dialog', { name: 'Delete “Pilot”?' });
		await expect.element(shown).toHaveAttribute('aria-busy', 'true');
		await userEvent.keyboard('{Escape}');
		await expect.element(shown).toBeVisible();
		expect(onclose).not.toHaveBeenCalled();

		await dialog.rerender({ busy: false });
		await expect.element(shown).not.toHaveAttribute('aria-busy');
		await userEvent.keyboard('{Escape}');
		expect(onclose).toHaveBeenCalledOnce();
	});
});

describe('Menu (story 1.7)', () => {
	const actions = createRawSnippet(() => ({
		render: () =>
			'<div><button type="button">Rename</button><button type="button">Duplicate</button></div>'
	}));
	const more = () => page.getByRole('button', { name: 'More actions for Pilot' });
	const action = (name: string) => page.getByRole('button', { name, includeHidden: true });

	it('opens below its button with focus on the first action, and closes with Escape', async () => {
		await render(Menu, { label: 'More actions for Pilot', children: actions });
		await expect.element(more()).toHaveAttribute('aria-expanded', 'false');
		await expect.element(action('Rename')).not.toBeVisible();
		expect(more().element().querySelector('svg')?.dataset.icon).toBe('more');

		await more().click();
		await expect.element(more()).toHaveAttribute('aria-expanded', 'true');
		await expect.element(action('Rename')).toHaveFocus();
		expect(more().element().getAttribute('aria-controls')).toBe(
			action('Rename').element().parentElement!.parentElement!.id
		);

		// Arrow keys move between the actions, round and round.
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(action('Duplicate')).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(action('Rename')).toHaveFocus();
		await userEvent.keyboard('{ArrowUp}');
		await expect.element(action('Duplicate')).toHaveFocus();
		// Other keys do nothing.
		await userEvent.keyboard('a');
		await expect.element(action('Duplicate')).toHaveFocus();

		await userEvent.keyboard('{Escape}');
		await expect.element(action('Rename')).not.toBeVisible();
		await expect.element(more()).toHaveFocus();
		// Keys do nothing while it's closed.
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(more()).toHaveFocus();
	});

	it('from its own button, ArrowDown goes to the first action and ArrowUp to the last', async () => {
		// Found in review, PR #52: ArrowUp from the button went to the second-to-last.
		await render(Menu, { label: 'More actions for Pilot', children: actions });
		await more().click();
		more().element().focus();
		await userEvent.keyboard('{ArrowUp}');
		await expect.element(action('Duplicate')).toHaveFocus();
		more().element().focus();
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(action('Rename')).toHaveFocus();
	});

	it('closes when its button is clicked again, when tabbing out or clicking elsewhere', async () => {
		// The other button comes after the menu, so tabbing out of the menu reaches it.
		await render(Menu, { label: 'More actions for Pilot', children: actions });
		await render(Button, { children: text('Elsewhere') });
		await more().click();
		await more().click();
		await expect.element(action('Rename')).not.toBeVisible();

		await more().click();
		await expect.element(action('Rename')).toBeVisible();
		await userEvent.tab();
		await userEvent.tab();
		await expect.element(action('Rename')).not.toBeVisible();

		await more().click();
		await page.getByRole('button', { name: 'Elsewhere' }).click();
		await expect.element(action('Rename')).not.toBeVisible();
		// A click elsewhere while it's closed changes nothing.
		await page.getByRole('button', { name: 'Elsewhere' }).click();
		await expect.element(more()).toHaveAttribute('aria-expanded', 'false');
	});

	it('closes when an action is chosen, with focus back on its button before the action runs', async () => {
		await render(Menu, { label: 'More actions for Pilot', children: actions });
		let focusedWhenRun: Element | null = null;
		action('Duplicate')
			.element()
			.addEventListener('click', () => (focusedWhenRun = document.activeElement));
		await more().click();
		await action('Duplicate').click();
		expect(focusedWhenRun).toBe(more().element());
		await expect.element(action('Duplicate')).not.toBeVisible();
		await expect.element(more()).toHaveFocus();
		// A click inside the menu that isn't on an action leaves it open.
		await more().click();
		(action('Rename').element().parentElement as HTMLElement).click();
		await expect.element(action('Rename')).toBeVisible();
	});
});
