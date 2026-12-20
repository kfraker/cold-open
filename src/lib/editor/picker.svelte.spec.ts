import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { scriptType } from '../script-types.ts';
import ElementPicker from './ElementPicker.svelte';

// The top bar's element picker (story 2.4): it shows the current element, and its list has every
// text element with its shortcut, the current one ticked and first to take focus.

const feature = scriptType('feature')!;
const picker = (name: string) => page.getByRole('button', { name: `Element: ${name}` });
/**
 * A choice in the list, by its element. Its name for screen readers ends with the shortcut. Finding
 * it while it's hidden also counts the tick, which screen readers don't read.
 */
const choice = (name: string) =>
	page.getByRole('button', { name: new RegExp(`^(✓ )?${name}( |$)`), includeHidden: true });

/** A choice's text as shown, with its spacing tidied. */
const shown = (name: string) => choice(name).element().textContent!.replace(/\s+/g, ' ').trim();

describe('ElementPicker', () => {
	it('shows the current element, and lists every text element with its shortcut', async () => {
		await render(ElementPicker, {
			type: feature,
			current: 'dialogue',
			apple: false,
			onpick: () => {}
		});
		await expect.element(picker('Dialogue')).toHaveAttribute('aria-expanded', 'false');
		await expect.element(page.getByTestId('toolbar-element')).toHaveTextContent('Dialogue');
		await expect.element(choice('Action')).not.toBeVisible();

		await picker('Dialogue').click();
		// Focus starts on the current element, which is marked and ticked.
		await expect.element(choice('Dialogue')).toHaveFocus();
		await expect.element(choice('Dialogue')).toHaveAttribute('aria-current', 'true');
		expect(shown('Dialogue')).toBe('✓ Dialogue Ctrl+5');
		await expect.element(choice('Dialogue')).toHaveAccessibleName('Dialogue Ctrl+5');
		await expect.element(choice('Action')).not.toHaveAttribute('aria-current');
		expect(shown('Action')).toBe('Action Ctrl+2');
		await expect.element(choice('Action')).toHaveAttribute('aria-keyshortcuts', 'Control+2');

		const names = [...document.querySelectorAll('.choice')].map(
			(button) => button.querySelector('span:nth-child(2)')!.textContent
		);
		expect(names).toEqual([
			'Scene heading',
			'Action',
			'Character',
			'Parenthetical',
			'Dialogue',
			'Transition',
			'Shot',
			'General',
			'Centred text'
		]);
		// Centred text has no shortcut: there are eight.
		await expect.element(choice('Centred text')).not.toHaveAttribute('aria-keyshortcuts');
		expect(choice('Centred text').element().querySelector('kbd')).toBeNull();
	});

	it('shows ⌘ on Apple devices', async () => {
		await render(ElementPicker, {
			type: feature,
			current: 'action',
			apple: true,
			onpick: () => {}
		});
		await picker('Action').click();
		await expect.element(choice('Shot')).toHaveAccessibleName('Shot ⌘7');
		await expect.element(choice('Shot')).toHaveAttribute('aria-keyshortcuts', 'Meta+7');
	});

	it('says which element was chosen, by click or by keyboard, and closes', async () => {
		const onpick = vi.fn();
		await render(ElementPicker, { type: feature, current: 'action', apple: false, onpick });
		await picker('Action').click();
		await choice('Transition').click();
		expect(onpick).toHaveBeenLastCalledWith('transition');
		await expect.element(choice('Transition')).not.toBeVisible();

		await picker('Action').click();
		await expect.element(choice('Action')).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}{Enter}');
		expect(onpick).toHaveBeenLastCalledWith('character');
	});

	it('closes when its button is clicked again, choosing nothing', async () => {
		const onpick = vi.fn();
		await render(ElementPicker, { type: feature, current: 'action', apple: false, onpick });
		await picker('Action').click();
		await picker('Action').click();
		await expect.element(picker('Action')).toHaveAttribute('aria-expanded', 'false');
		await expect.element(choice('Action')).not.toBeVisible();
		expect(onpick).not.toHaveBeenCalled();
	});

	it('before the editor has said, shows no element and focuses the first', async () => {
		await render(ElementPicker, {
			type: feature,
			current: undefined,
			apple: false,
			onpick: () => {}
		});
		await expect.element(page.getByTestId('toolbar-element')).toHaveTextContent('');
		await page.getByRole('button', { name: 'Element:' }).click();
		await expect.element(choice('Scene heading')).toHaveFocus();
	});
});
