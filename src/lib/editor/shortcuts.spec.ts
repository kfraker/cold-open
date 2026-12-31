import { describe, expect, it } from 'vitest';
import type { ScriptType } from '../script-type-schema.ts';
import { scriptType } from '../script-types.ts';
import {
	ariaKeys,
	elementDigit,
	elementShortcuts,
	isApple,
	keyLabel,
	opensShortcuts,
	shortcutSheet
} from './shortcuts.ts';

// Keyboard shortcuts (story 2.4): which element each digit gives, how keys are shown on each
// device, which key presses count, and the cheat sheet.

const feature = scriptType('feature')!;

/** A key press, with no modifiers unless given. */
const press = (
	code: string,
	key: string,
	mods: Partial<Record<'ctrl' | 'meta' | 'alt', boolean>> = {}
) => ({
	code,
	key,
	ctrlKey: mods.ctrl ?? false,
	metaKey: mods.meta ?? false,
	altKey: mods.alt ?? false
});

describe('elementShortcuts', () => {
	it("gives the feature screenplay's first eight text elements 1 to 8, in its order", () => {
		expect(elementShortcuts(feature)).toEqual([
			{ id: 'sceneHeading', name: 'Scene heading', digit: '1' },
			{ id: 'action', name: 'Action', digit: '2' },
			{ id: 'character', name: 'Character', digit: '3' },
			{ id: 'parenthetical', name: 'Parenthetical', digit: '4' },
			{ id: 'dialogue', name: 'Dialogue', digit: '5' },
			{ id: 'transition', name: 'Transition', digit: '6' },
			{ id: 'shot', name: 'Shot', digit: '7' },
			{ id: 'general', name: 'General', digit: '8' }
		]);
	});

	it('skips elements without text, such as a page break', () => {
		const breakFirst: ScriptType = {
			...feature,
			elements: [feature.elements.at(-1)!, ...feature.elements.slice(0, 2)]
		};
		expect(elementShortcuts(breakFirst).map(({ id }) => id)).toEqual(['sceneHeading', 'action']);
	});
});

describe('isApple', () => {
	it('is true on a Mac, iPhone or iPad, and false elsewhere', () => {
		for (const platform of ['MacIntel', 'iPhone', 'iPad', 'iPod touch'])
			expect(isApple(platform)).toBe(true);
		for (const platform of ['Win32', 'Linux x86_64', 'Linux armv81', ''])
			expect(isApple(platform)).toBe(false);
	});
});

describe('keyLabel and ariaKeys', () => {
	it('show Ctrl elsewhere and ⌘ on Apple devices', () => {
		expect(keyLabel(['Mod', '1'], false)).toBe('Ctrl+1');
		expect(keyLabel(['Mod', '1'], true)).toBe('⌘1');
		expect(keyLabel(['Shift', 'Tab'], false)).toBe('Shift+Tab');
		expect(keyLabel(['Shift', 'Tab'], true)).toBe('⇧Tab');
		expect(keyLabel(['Escape'], false)).toBe('Esc');
		expect(keyLabel(['?'], true)).toBe('?');
	});

	it('name the keys for screen readers', () => {
		expect(ariaKeys(['Mod', '5'], false)).toBe('Control+5');
		expect(ariaKeys(['Mod', '5'], true)).toBe('Meta+5');
	});
});

describe('elementDigit', () => {
	it('reads Ctrl + 1–8 elsewhere and ⌘ + 1–8 on Apple devices, from the key or keypad', () => {
		expect(elementDigit(press('Digit1', '1', { ctrl: true }), false)).toBe(1);
		expect(elementDigit(press('Numpad8', '8', { ctrl: true }), false)).toBe(8);
		expect(elementDigit(press('Digit3', '3', { meta: true }), true)).toBe(3);
	});

	it('reads the key by its place, so a French keyboard’s & key is 1', () => {
		expect(elementDigit(press('Digit1', '&', { ctrl: true }), false)).toBe(1);
	});

	it('ignores other digits, other keys, a missing or extra modifier, and Alt', () => {
		expect(elementDigit(press('Digit9', '9', { ctrl: true }), false)).toBeUndefined();
		expect(elementDigit(press('Digit0', '0', { ctrl: true }), false)).toBeUndefined();
		expect(elementDigit(press('KeyA', 'a', { ctrl: true }), false)).toBeUndefined();
		expect(elementDigit(press('Digit1', '1'), false)).toBeUndefined();
		expect(elementDigit(press('Digit1', '1', { meta: true }), false)).toBeUndefined();
		expect(elementDigit(press('Digit1', '1', { ctrl: true }), true)).toBeUndefined();
		expect(elementDigit(press('Digit1', '1', { ctrl: true, meta: true }), true)).toBeUndefined();
		expect(elementDigit(press('Digit1', '1', { ctrl: true, alt: true }), false)).toBeUndefined();
		// With Num Lock off the number pad's keys move the cursor, and Ctrl + them jumps by words or
		// to the end (code review).
		expect(elementDigit(press('Numpad1', 'End', { ctrl: true }), false)).toBeUndefined();
		expect(elementDigit(press('Numpad4', 'ArrowLeft', { ctrl: true }), false)).toBeUndefined();
	});
});

describe('opensShortcuts', () => {
	it('opens with Ctrl or ⌘ + /, even in text, read by character', () => {
		expect(opensShortcuts(press('Slash', '/', { ctrl: true }), false, true)).toBe(true);
		expect(opensShortcuts(press('Slash', '/', { meta: true }), true, true)).toBe(true);
		// A German keyboard's / is Shift + 7.
		expect(opensShortcuts(press('Digit7', '/', { ctrl: true }), false, false)).toBe(true);
		// Where the US keyboard has /, a German one has -, and Ctrl + - zooms out.
		expect(opensShortcuts(press('Slash', '-', { ctrl: true }), false, false)).toBe(false);
		expect(opensShortcuts(press('KeyK', 'k', { ctrl: true }), false, false)).toBe(false);
	});

	it('opens with ? only outside text, and not with a modifier', () => {
		expect(opensShortcuts(press('Slash', '?'), false, false)).toBe(true);
		expect(opensShortcuts(press('Slash', '?'), false, true)).toBe(false);
		expect(opensShortcuts(press('Slash', '?', { alt: true }), false, false)).toBe(false);
		// Ctrl on a Mac, which isn't ⌘ there.
		expect(opensShortcuts(press('Slash', '?', { ctrl: true }), true, false)).toBe(false);
		expect(opensShortcuts(press('Slash', '/', { meta: true }), false, false)).toBe(false);
		expect(opensShortcuts(press('KeyA', 'a'), false, false)).toBe(false);
	});
});

describe('shortcutSheet', () => {
	it('lists the feature screenplay’s keys, as shown elsewhere', () => {
		const sheet = shortcutSheet(feature, false);
		expect(sheet.map(({ title }) => title)).toEqual([
			'Change the element',
			'New lines',
			'Style',
			'Undo',
			'Leaving and help'
		]);
		expect(sheet[0]!.rows.slice(0, 2)).toEqual([
			{ keys: ['Ctrl+1'], does: 'Scene heading' },
			{ keys: ['Ctrl+2'], does: 'Action' }
		]);
		expect(sheet[0]!.rows.slice(8)).toEqual([
			{ keys: ['Tab'], does: 'On an empty line, the next element' },
			{ keys: ['Shift+Tab'], does: 'On an empty line, the element before' }
		]);
		expect(sheet[1]!.rows).toContainEqual({
			keys: ['Tab'],
			does: 'At the end of dialogue, a new parenthetical'
		});
		// Story 2.11: Bold, italic and underline.
		expect(sheet[2]!.rows).toEqual([
			{ keys: ['Ctrl+B'], does: 'Bold' },
			{ keys: ['Ctrl+I'], does: 'Italic' },
			{ keys: ['Ctrl+U'], does: 'Underline' }
		]);
		// Story 2.8, with a note that undo can take out words typed inside the writer's changes.
		expect(sheet[3]!.rows).toEqual([
			{ keys: ['Ctrl+Z'], does: 'Undo your last change' },
			{ keys: ['Ctrl+Shift+Z'], does: 'Redo' },
			{ keys: ['Ctrl+Y'], does: 'Redo' }
		]);
		expect(sheet[3]!.note).toMatch(/only your own changes.*words typed inside them/);
		expect(sheet[4]!.rows).toEqual([
			{ keys: ['Esc', 'Tab'], does: 'Leave the script' },
			{ keys: ['Ctrl+/'], does: 'These shortcuts' },
			{ keys: ['?'], does: 'These shortcuts, outside the script' }
		]);
	});

	it('shows ⌘ on Apple devices', () => {
		const sheet = shortcutSheet(feature, true);
		expect(sheet[0]!.rows[0]).toEqual({ keys: ['⌘1'], does: 'Scene heading' });
		expect(sheet[2]!.rows[0]).toEqual({ keys: ['⌘B'], does: 'Bold' });
		expect(sheet[3]!.rows[1]).toEqual({ keys: ['⌘⇧Z'], does: 'Redo' });
		expect(sheet[4]!.rows[1]).toEqual({ keys: ['⌘/'], does: 'These shortcuts' });
	});

	it('lists Tab at the end of a line only for a type that has it', () => {
		const plain: ScriptType = {
			...feature,
			elements: feature.elements.map((element) =>
				element.kind === 'text' ? { ...element, keys: { enter: element.keys.enter } } : element
			)
		};
		const rows = shortcutSheet(plain, false)[1]!.rows;
		expect(rows.map(({ keys }) => keys[0])).toEqual(['Enter', 'Enter', 'Backspace']);
	});
});
