import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { Button, GoogleButton, Icon, IconButton, ToggleGroup } from './index';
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
