// Keyboard shortcuts (story 2.4): Ctrl (⌘ on Apple devices) + 1–8 changes the current element to
// the type's first eight text elements, in the order the type lists them, and the cheat sheet in
// the Help menu lists every key the editor knows. The sheet is built from the script type, so a
// type's own rules (Tab at the end of dialogue, say) are listed as that type has them.
//
// This module has no editor code in it, so the Help menu can use it on every page.
import type { ScriptType, TextElement } from '../script-type-schema.ts';

/** How many elements have a shortcut: Ctrl + 1 to 8. */
export const SHORTCUT_COUNT = 8;

/** A key or combination as written in the code: `['Mod', '1']`, `['Shift', 'Tab']`, `['?']`. */
export type Keys = string[];

const textElements = (type: ScriptType) =>
	type.elements.filter((element): element is TextElement => element.kind === 'text');

/** The elements with a shortcut, and the digit that goes with Ctrl or ⌘ for each. */
export function elementShortcuts(type: ScriptType): { id: string; name: string; digit: string }[] {
	return textElements(type)
		.slice(0, SHORTCUT_COUNT)
		.map((element, i) => ({ id: element.id, name: element.name, digit: String(i + 1) }));
}

/** Whether the device is a Mac, iPhone or iPad, from `navigator.platform`. */
export function isApple(platform: string): boolean {
	return /^(Mac|iPhone|iPad|iPod)/.test(platform);
}

const SHOWN: Record<string, [other: string, apple: string]> = {
	Mod: ['Ctrl', '⌘'],
	Shift: ['Shift', '⇧'],
	Escape: ['Esc', 'Esc']
};

/** Keys as shown: "Ctrl+1" or "⌘1", "Shift+Tab" or "⇧Tab". */
export function keyLabel(keys: Keys, apple: boolean): string {
	const shown = keys.map((key) => SHOWN[key]?.[apple ? 1 : 0] ?? key);
	return shown.join(apple ? '' : '+');
}

/** Keys for `aria-keyshortcuts`: "Control+1" or "Meta+1". */
export function ariaKeys(keys: Keys, apple: boolean): string {
	return keys.map((key) => (key === 'Mod' ? (apple ? 'Meta' : 'Control') : key)).join('+');
}

type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>;

/** Ctrl is held (⌘ on Apple devices), without Alt or the other one. */
function withMod(event: KeyPress, apple: boolean): boolean {
	if (event.altKey) return false;
	return apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

/**
 * The element shortcut pressed, 1 to 8, if it is one. The digit is read from the key's place, not
 * its character, so it works on keyboards whose digits need Shift (French, for one). A number pad
 * key counts only when it types its digit: with Num Lock off it moves the cursor instead.
 */
export function elementDigit(event: KeyPress, apple: boolean): number | undefined {
	const [, pad, digit] = /^(Digit|Numpad)(\d)$/.exec(event.code) ?? [];
	if (!withMod(event, apple) || digit === undefined) return undefined;
	if (pad === 'Numpad' && event.key !== digit) return undefined;
	const n = Number(digit);
	return n >= 1 && n <= SHORTCUT_COUNT ? n : undefined;
}

/**
 * Whether the key opens the cheat sheet: Ctrl or ⌘ + / anywhere, and ? outside text. These are read
 * by character: where / is on the US keyboard, a German one has -, and Ctrl + - zooms out.
 */
export function opensShortcuts(event: KeyPress, apple: boolean, inText: boolean): boolean {
	if (withMod(event, apple)) return event.key === '/';
	return !inText && event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey;
}

/** One line of the cheat sheet: keys pressed one after the other, and what they do. */
export type SheetRow = { keys: string[]; does: string };
/** A part of the cheat sheet, with a note under its keys if it needs one. */
export type SheetSection = { title: string; rows: SheetRow[]; note?: string };

/** The cheat sheet for a script type, with keys shown as on this device. */
export function shortcutSheet(type: ScriptType, apple: boolean): SheetSection[] {
	const row = (keys: Keys[], does: string): SheetRow => ({
		keys: keys.map((k) => keyLabel(k, apple)),
		does
	});
	const name = (id: string) => type.elements.find((element) => element.id === id)!.name;
	const tabAtEnd = textElements(type).flatMap(({ id, keys }) =>
		keys.tabAtEnd
			? [
					row(
						[['Tab']],
						`At the end of ${name(id).toLowerCase()}, a new ${name(keys.tabAtEnd).toLowerCase()}`
					)
				]
			: []
	);
	return [
		{
			title: 'Change the element',
			rows: [
				...elementShortcuts(type).map(({ name, digit }) => row([['Mod', digit]], name)),
				row([['Tab']], 'On an empty line, the next element'),
				row([['Shift', 'Tab']], 'On an empty line, the element before')
			]
		},
		{
			title: 'New lines',
			rows: [
				row([['Enter']], 'A new line, in the element that usually comes next'),
				row([['Enter']], 'On an empty line, back to the flow, such as dialogue to action'),
				...tabAtEnd,
				row([['Backspace']], 'On an empty line, removes it')
			]
		},
		{
			title: 'Style',
			rows: [
				row([['Mod', 'B']], 'Bold'),
				row([['Mod', 'I']], 'Italic'),
				row([['Mod', 'U']], 'Underline')
			]
		},
		{
			title: 'Undo',
			rows: [
				row([['Mod', 'Z']], 'Undo your last change'),
				row([['Mod', 'Shift', 'Z']], 'Redo'),
				row([['Mod', 'Y']], 'Redo')
			],
			note: 'Undo takes back only your own changes, though it can also take out words typed inside them since.'
		},
		{
			title: 'Leaving and help',
			rows: [
				row([['Escape'], ['Tab']], 'Leave the script'),
				row([['Mod', '/']], 'These shortcuts'),
				row([['?']], 'These shortcuts, outside the script')
			]
		}
	];
}
