import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { scriptType } from '../script-types.ts';
import ScriptEditor from './ScriptEditor.svelte';

// Screen readers hear the element type on every new line (story 2.10), from a polite live region.

const feature = scriptType('feature')!;
const textbox = page.getByRole('textbox', { name: 'Script' });
const said = page.getByTestId('line-type');
/** What the live region says now. */
const saying = () => said.element().textContent!.trim();
const spoken = () => said.element().querySelector('span');

/**
 * Presses `keys` and waits for the next type to be said, as a new piece of text, so a screen reader
 * says it even if it's the same as the last. Each is waited for before the next key: keys sent
 * faster than 40 ms apart, quicker than anyone types, can reach the editor before it has seen where
 * the last one put the cursor, with or without this story's change.
 */
async function press(keys: string) {
	const before = spoken();
	await userEvent.keyboard(keys);
	await expect.poll(spoken).not.toBe(before);
	return saying();
}

describe('the element type said on each new line', () => {
	it('is nothing as the script opens, then the type of each line the cursor moves to', async () => {
		const { unmount } = await render(ScriptEditor, {
			type: feature,
			label: 'Script',
			onelement: vi.fn()
		});
		await expect.element(textbox).toHaveFocus();
		await expect.element(said).toHaveAttribute('aria-live', 'polite');

		// Nothing as it opens, or while typing along a line.
		await userEvent.keyboard('int. bar');
		await new Promise((done) => setTimeout(done, 100));
		expect(saying()).toBe('');

		expect(await press('{Enter}')).toBe('Action');
		expect(await press('Rain.{Enter}')).toBe('Action');
		expect(await press('{ArrowUp}')).toBe('Action');
		expect(await press('{ArrowUp}')).toBe('Scene heading');
		// Changing the line's element says the new one: Tab on the empty line at the end.
		expect(await press('{ArrowDown}')).toBe('Action');
		expect(await press('{ArrowDown}')).toBe('Action');
		expect(await press('{Tab}')).toBe('Character');
		unmount();
	});
});
