// Story 2.2: the script editor. A project opens on its script, where each paragraph is one element
// of its script type, shown with that element's margins, capitals and spacing. The current element
// shows in the top bar and the details panel. Pasting from another app keeps only the text, with
// bold, italic and underline, as action, or dialogue in dialogue (threat T3). The browser's own
// spell check is on. The project menu beside the title renames it, and deletes it for its owner.
// Saving (story 2.6) is tested in saving.e2e.ts. Each browser has its own writer (settings.ts),
// whose projects are cleared first.
import type { Locator, Page, TestInfo } from '@playwright/test';
import { axeViolations, expect, test } from './fixtures';
import { signIn } from './google';
import { addProject, clearProjects, savedVersion } from './project-helpers';
import { PARTNER, scriptwriter } from './settings';

/**
 * Pastes as the browser would from another app, with these kinds of data on the clipboard: a paste
 * event, which the editor handles. Firefox ignores a paste event made by a page, so there it goes
 * to the editor's own paste, which reads the clipboard's data the same way.
 */
function paste(script: Locator, data: Record<string, string>) {
	return script.evaluate((element, data) => {
		const clipboardData = new DataTransfer();
		for (const [kind, value] of Object.entries(data)) clipboardData.setData(kind, value);
		const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
		element.dispatchEvent(event);
		if (event.defaultPrevented) return;
		type View = { pasteHTML(html: string): void; pasteText(text: string): void };
		const { view } = (element as unknown as { editor: { view: View } }).editor;
		if (data['text/html']) view.pasteHTML(data['text/html']);
		else view.pasteText(data['text/plain']!);
	}, data);
}

/** The elements in the script, by their ids in the script type. */
const elementTypes = (script: Locator) =>
	script.locator('[data-type]').evaluateAll((all) => all.map((el) => el.getAttribute('data-type')));

/**
 * The current element, as the top bar shows it on a desktop and the details panel shows it
 * everywhere. On a phone the top bar has no room for it: the phone toolbar shows it (story 2.9),
 * and the details panel is a drawer.
 */
async function expectElement(page: Page, testInfo: TestInfo, name: string) {
	const details = page.getByTestId('details-element');
	if (testInfo.project.use.isMobile) {
		await expect(page.getByTestId('toolbar-element')).toBeHidden();
		await expect(page.getByRole('button', { name: `Element: ${name}` })).toBeVisible();
		await expect(page.getByTestId('phone-element')).toHaveText(name);
		await expect(details).toBeHidden();
	} else {
		await expect(page.getByRole('button', { name: `Element: ${name}` })).toBeVisible();
		await expect(page.getByTestId('toolbar-element')).toHaveText(name);
		await expect(details).toHaveText(name);
	}
}

test(
	'I write in the editor: each element is laid out as its type says, and a paste keeps only the text',
	{ tag: '@F05' },
	async ({ page }, testInfo) => {
		const writer = scriptwriter(testInfo.project.name);
		await clearProjects(writer.email);
		const id = await addProject({ title: 'Low Tide', owner: writer.email, minutesAgo: 5 });
		const script = page.getByRole('textbox', { name: 'Script' });

		await test.step('it opens on an empty scene heading, ready to type, saved', async () => {
			await signIn(page, writer, `/projects/${id}`);
			await expect(page.getByRole('heading', { level: 1, name: 'Low Tide' })).toBeVisible();
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			await expect(script).toBeFocused();
			expect(await elementTypes(script)).toEqual(['sceneHeading']);
			await expect(page.getByTestId('save-status')).toHaveText('Saved');
			await expectElement(page, testInfo, 'Scene heading');
		});

		await test.step("the browser's own spell check is on", async () => {
			await expect(script).toHaveAttribute('spellcheck', 'true');
			expect(await script.evaluate((element: HTMLElement) => element.spellcheck)).toBe(true);
		});

		await test.step('a scene heading shows in capitals, and keeps the text as typed', async () => {
			await script.locator('[data-type]').click();
			await page.keyboard.type('int. harbor office - night');
			const heading = script.locator('[data-type="sceneHeading"]');
			await expect(heading).toHaveCSS('text-transform', 'uppercase');
			expect(await heading.textContent()).toBe('int. harbor office - night');
		});

		await test.step('pasted from another app: only the text, bold, italic and underline, as action', async () => {
			await page.evaluate(() => Object.assign(window, { pasteRan: false }));
			await paste(script, {
				'text/html':
					'<p style="font-size:72px;color:red">, upstairs <b>loft</b></p>' +
					'<h1 class="title">Rain <em>needles</em> the <u>window</u>.</h1>' +
					'<img src="x" onerror="window.pasteRan = true">' +
					'<p><a href="javascript:window.pasteRan = true">A link</a> and <s>struck</s>.</p>' +
					'<script>window.pasteRan = true</script>'
			});
			// The first line joins the scene heading the cursor is in; the rest become action.
			expect(await elementTypes(script)).toEqual(['sceneHeading', 'action', 'action']);
			await expect(script.locator('[data-type="sceneHeading"]')).toHaveText(
				'int. harbor office - night, upstairs loft'
			);
			await expect(script.locator('strong')).toHaveText('loft');
			await expect(script.locator('em')).toHaveText('needles');
			await expect(script.locator('u')).toHaveText('window');
			await expect(script.locator('[data-type="action"]').last()).toHaveText('A link and struck.');
			await expect(script.locator('img, a, s, script, h1, [style], .title')).toHaveCount(0);
			expect(await page.evaluate(() => (window as unknown as { pasteRan: boolean }).pasteRan)).toBe(
				false
			);
			await expectElement(page, testInfo, 'Action');
		});

		await test.step('each element has its indent and width, in inches on the page', async () => {
			// Elements copied within the editor keep what they are.
			await paste(script, {
				'text/html':
					'<div data-pm-slice="0 0 []" data-cold-open=""><p data-type="character">maren</p>' +
					'<p data-type="parenthetical">(quietly)</p>' +
					'<p data-type="dialogue">You told them the channel was clear.</p>' +
					'<p data-type="transition">cut to:</p></div>'
			});
			const inch = (await script.boundingBox())!.width / 8.5;
			const left = async (type: string) => {
				const box = (await script.locator(`[data-type="${type}"]`).first().boundingBox())!;
				const page = (await script.boundingBox())!;
				return (box.x - page.x) / inch;
			};
			// 1.5in page margin, plus each element's own indent.
			expect(await left('action')).toBeCloseTo(1.5, 1);
			expect(await left('character')).toBeCloseTo(1.5 + 2.3, 1);
			expect(await left('parenthetical')).toBeCloseTo(1.5 + 1.5, 1);
			expect(await left('dialogue')).toBeCloseTo(1.5 + 1, 1);
			const dialogue = (await script.locator('[data-type="dialogue"]').boundingBox())!;
			expect(dialogue.width / inch).toBeLessThanOrEqual(3.5 + 0.01);
			await expect(script.locator('[data-type="character"]')).toHaveCSS(
				'text-transform',
				'uppercase'
			);
			await expect(script.locator('[data-type="transition"]')).toHaveCSS('text-align', 'right');
		});

		await test.step('pasted into dialogue, it becomes dialogue', async () => {
			await script.locator('[data-type="dialogue"]').click();
			await page.keyboard.press('End');
			await expectElement(page, testInfo, 'Dialogue');
			await script.locator('[data-type="dialogue"]').click();
			await page.keyboard.press('End');
			await paste(script, { 'text/plain': ' It was.\nIt never was.' });
			expect(await elementTypes(script)).toEqual([
				'sceneHeading',
				'action',
				'action',
				'character',
				'parenthetical',
				'dialogue',
				'dialogue',
				'transition'
			]);
			expect(await axeViolations(page)).toEqual([]);
		});
	}
);

test('a menu I open while the script is still opening stays open', async ({ page }, testInfo) => {
	// Found in a full run (Firefox, under load): the script opens a moment after the page, once it
	// has checked this device and the other tabs (story 2.6), and took the cursor from the menu.
	const writer = scriptwriter(testInfo.project.name);
	await clearProjects(writer.email);
	const id = await addProject({ title: 'Night Shift', owner: writer.email, minutesAgo: 5 });
	// Each tab check takes 3 seconds longer, on every lock in the page.
	await page.addInitScript(() => {
		const request = LockManager.prototype.request;
		LockManager.prototype.request = function (this: LockManager, ...args: unknown[]) {
			return new Promise((done) => setTimeout(done, 3000)).then(() =>
				(request as (...a: unknown[]) => Promise<unknown>).apply(this, args)
			);
		} as typeof request;
	});
	await signIn(page, writer, `/projects/${id}`);
	await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
	await expect(page.getByRole('textbox', { name: 'Script' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Project actions for Night Shift' }).click();
	await expect(page.getByRole('button', { name: 'Rename' })).toBeFocused();
	await expect(page.getByRole('textbox', { name: 'Script' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Rename' })).toBeFocused();
});

test(
	"a co-writer's project menu has Rename but not Delete, and the details say it's shared",
	{ tag: '@F05' },
	async ({ page }, testInfo) => {
		const writer = scriptwriter(testInfo.project.name);
		await clearProjects(writer.email);
		const id = await addProject({
			title: 'Night Shift',
			owner: PARTNER.email,
			coWriter: writer.email,
			minutesAgo: 5
		});
		await signIn(page, writer, `/projects/${id}`);
		await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
		const menu = page.getByRole('button', { name: 'Project actions for Night Shift' });
		await menu.click();
		await expect(page.getByRole('button', { name: 'Rename' })).toBeFocused();
		await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(menu).toBeFocused();
		if (testInfo.project.use.isMobile) await page.getByRole('button', { name: 'Details' }).click();
		await expect(page.getByText('Feature screenplay, as co-writer')).toBeVisible();
		expect(await axeViolations(page)).toEqual([]);
	}
);

// Story 2.3: Enter and Tab move between elements, as the script type's rules say, and Escape lets
// the next Tab leave the script. Phones have no Tab key: their toolbar's Next does what Tab does,
// naming the element it gives first (story 2.9).
test(
	'I write a scene with Enter and Tab (or Next on a phone) moving between elements',
	{ tag: '@F09' },
	async ({ page }, testInfo) => {
		const phone = Boolean(testInfo.project.use.isMobile);
		const writer = scriptwriter(testInfo.project.name);
		await clearProjects(writer.email);
		const id = await addProject({ title: 'Lamp Room', owner: writer.email, minutesAgo: 5 });
		const script = page.getByRole('textbox', { name: 'Script' });
		await signIn(page, writer, `/projects/${id}`);
		await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
		await expect(script).toBeFocused();
		const type = (text: string) => page.keyboard.type(text);
		const press = (key: string) => page.keyboard.press(key);
		const next = page.getByRole('button', { name: /^Next\b/ });
		/** Tab, or on a phone the toolbar's Next, which says first what it gives. */
		const tab = async (gives: string) => {
			if (!phone) return press('Tab');
			await expect(next).toHaveAccessibleName(`Next: ${gives}`);
			await next.tap();
			// The script keeps the focus, so the keyboard stays open.
			await expect(script).toBeFocused();
		};

		await test.step('Enter after a scene heading gives action, and Tab on empty action a character', async () => {
			await type('int. lighthouse - night');
			await press('Enter');
			await expectElement(page, testInfo, 'Action');
			await type('Waves hit the glass.');
			await press('Enter');
			await tab('Character');
			await expectElement(page, testInfo, 'Character');
			await type('maren');
		});

		await test.step('Enter after a character gives dialogue; Tab at its end, a parenthetical', async () => {
			await press('Enter');
			await expectElement(page, testInfo, 'Dialogue');
			await type("We're out of oil.");
			await tab('Parenthetical');
			await expectElement(page, testInfo, 'Parenthetical');
			await type('(quietly)');
			await press('Enter');
			await type('Then we wait.');
		});

		await test.step('Enter on an empty line moves on, and Backspace removes an empty line', async () => {
			await press('Enter');
			await expectElement(page, testInfo, 'Action');
			await press('Enter');
			await expectElement(page, testInfo, 'Scene heading');
			await press('Backspace');
			await expectElement(page, testInfo, 'Dialogue');
			await press('Enter');
			await tab('Character');
			await tab('Transition');
			await expectElement(page, testInfo, 'Transition');
			await type('cut to:');
			expect(await elementTypes(script)).toEqual([
				'sceneHeading',
				'action',
				'character',
				'dialogue',
				'parenthetical',
				'dialogue',
				'transition'
			]);
			await expect(script.locator('[data-type="transition"]')).toHaveText('cut to:');
		});

		// Phones have no Tab key to leave the script with. At the end of a transition, Tab does
		// nothing, so Next is greyed out.
		if (phone) {
			await expect(next).toBeDisabled();
			await expect(next).toHaveAccessibleName('Next');
			expect(await axeViolations(page)).toEqual([]);
			return;
		}
		await test.step('Shift+Tab stays in the script; Escape, then Tab, leaves it', async () => {
			await press('Shift+Tab');
			await expect(script).toBeFocused();
			await press('Escape');
			await press('Shift+Tab');
			await expect(script).not.toBeFocused();
			await expect(script).toHaveAccessibleDescription(
				'Enter and Tab change the element, and so do Control 1 to 8. To leave the script, press Escape, then Tab. Control slash lists the keyboard shortcuts.'
			);
			expect(await axeViolations(page)).toEqual([]);
		});
	}
);

// Story 2.4: Ctrl (⌘ on a Mac) + 1–8 and the top bar's element picker change the current element,
// and the Help menu, ?, and Ctrl+/ open the keyboard shortcuts. Phones use the picker in their
// toolbar (story 2.9), tested below.
test(
	'I change an element with Ctrl + a number or the picker, and look up the keyboard shortcuts',
	{ tag: '@F10' },
	async ({ page }, testInfo) => {
		test.skip(!!testInfo.project.use.isMobile, 'Phones have no keys for this: tested below.');
		const writer = scriptwriter(testInfo.project.name);
		await clearProjects(writer.email);
		const id = await addProject({ title: 'Signal Box', owner: writer.email, minutesAgo: 5 });
		const script = page.getByRole('textbox', { name: 'Script' });
		const sheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
		await signIn(page, writer, `/projects/${id}`);
		await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
		await expect(script).toBeFocused();

		await test.step('Ctrl + 3 makes the line a character, keeping its text', async () => {
			await page.keyboard.type('the signalman');
			await page.keyboard.press('ControlOrMeta+3');
			await expectElement(page, testInfo, 'Character');
			await expect(script.locator('[data-type="character"]')).toHaveText('the signalman');
			await expect(script).toBeFocused();
		});

		await test.step('The picker lists the elements, and choosing one goes back to the script', async () => {
			await page.getByRole('button', { name: 'Element: Character' }).click();
			await expect(page.getByRole('button', { name: /^Character\b/ })).toBeFocused();
			expect(await axeViolations(page)).toEqual([]);
			await page.getByRole('button', { name: /^Transition\b/ }).click();
			await expectElement(page, testInfo, 'Transition');
			await expect(script).toBeFocused();
			await page.keyboard.type(' waits');
			await expect(script.locator('[data-type="transition"]')).toHaveText('the signalman waits');
		});

		// Below 75rem wide the details panel is a drawer, and everything behind it is unusable.
		await test.step('The picker is unusable while a drawer is open', async () => {
			const size = page.viewportSize()!;
			await page.setViewportSize({ width: 1000, height: size.height });
			const picker = page.getByRole('button', { name: 'Element: Transition' });
			await expect(picker).toBeVisible();
			await page.getByRole('button', { name: 'Details' }).click();
			expect(await picker.evaluate((button) => button.closest('[inert]') !== null)).toBe(true);
			await page.keyboard.press('Escape');
			expect(await picker.evaluate((button) => button.closest('[inert]') !== null)).toBe(false);
			await page.setViewportSize(size);
		});

		await test.step('The Help menu opens the keyboard shortcuts', async () => {
			const help = page.getByRole('button', { name: 'Help' });
			await help.click();
			await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
			await expect(sheet).toBeVisible();
			await expect(sheet).toContainText('Scene heading');
			expect(await axeViolations(page)).toEqual([]);
			await sheet.getByRole('button', { name: 'Close' }).click();
			await expect(sheet).toBeHidden();
			await expect(help).toBeFocused();
		});

		await test.step('? opens them outside the script, and Ctrl + / inside it', async () => {
			await page.keyboard.press('?');
			await expect(sheet).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(sheet).toBeHidden();
			await script.click();
			await page.keyboard.press('?');
			await expect(sheet).toBeHidden();
			await expect(script).toContainText('?');
			await page.keyboard.press('ControlOrMeta+/');
			await expect(sheet).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(sheet).toBeHidden();
		});
	}
);

// Story 2.10: everything in the editor works by keyboard alone, and a screen reader hears each
// line's element as the cursor moves to it, from a polite live region. Phones have no keyboard to
// test: their toolbar (2.9) is tested by touch above.
test(
	'I write and change elements by keyboard alone, hearing each line’s element as I reach it',
	{ tag: ['@F09', '@F10'] },
	async ({ page }, testInfo) => {
		test.skip(!!testInfo.project.use.isMobile, 'Phones have no keyboard: tested by touch above.');
		const writer = scriptwriter(testInfo.project.name);
		await clearProjects(writer.email);
		const id = await addProject({ title: 'Fog Bell', owner: writer.email, minutesAgo: 5 });
		const script = page.getByRole('textbox', { name: 'Script' });
		const said = page.getByTestId('line-type');
		const sheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
		const press = (key: string) => page.keyboard.press(key);
		/** Presses `key` and expects `type` to be said, as a new piece of text. */
		const hear = async (key: string, type: string) => {
			const before = await said.locator('span').elementHandle();
			await press(key);
			await expect
				.poll(() => said.locator('span').evaluate((span, old) => span !== old, before))
				.toBe(true);
			await expect(said).toHaveText(type);
		};
		/** Leaves the script with Escape, then goes back with Shift+Tab to the control `name`. */
		const reach = async (name: RegExp) => {
			const control = page.getByRole('button', { name });
			await press('Escape');
			for (let tries = 0; tries < 10; tries++) {
				await press('Shift+Tab');
				if (await control.evaluate((el) => el === document.activeElement)) return control;
			}
			throw new Error(`Shift+Tab never reached ${name}`);
		};
		await signIn(page, writer, `/projects/${id}`);
		await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);

		await test.step('The empty script is a labelled multi-line text box, with nothing said yet', async () => {
			await expect(script).toBeFocused();
			await expect(script).toHaveAttribute('aria-multiline', 'true');
			await expect(said).toHaveAttribute('aria-live', 'polite');
			await expect(said).toHaveText('');
			expect(await axeViolations(page)).toEqual([]);
		});

		await test.step('Each new line says its element: by Enter, by Tab, and by the arrow keys', async () => {
			await page.keyboard.type('int. lighthouse - night');
			await hear('Enter', 'Action');
			await page.keyboard.type('Fog rolls in.');
			await hear('Enter', 'Action');
			await hear('Tab', 'Character');
			await page.keyboard.type('maren');
			await hear('Enter', 'Dialogue');
			await page.keyboard.type('Ring the bell.');
			await hear('ArrowUp', 'Character');
			await hear('ArrowDown', 'Dialogue');
			expect(await axeViolations(page)).toEqual([]);
		});

		await test.step('The element picker opens, moves and chooses by keys, and says the new element', async () => {
			await reach(/^Element: Dialogue\b/);
			await press('Enter');
			await expect(page.getByRole('button', { name: /^Dialogue\b/ })).toBeFocused();
			expect(await axeViolations(page)).toEqual([]);
			await press('ArrowDown');
			await expect(page.getByRole('button', { name: /^Transition\b/ })).toBeFocused();
			await hear('Enter', 'Transition');
			await expect(script).toBeFocused();
			await expectElement(page, testInfo, 'Transition');
		});

		await test.step('The Undo button works by keys, and the element it brings back is said', async () => {
			await reach(/^Undo$/);
			await hear('Enter', 'Dialogue');
			await expect(script).toBeFocused();
			await expectElement(page, testInfo, 'Dialogue');
		});

		await test.step('Ctrl + / opens the shortcuts, and Escape closes them, back to the script', async () => {
			await press('ControlOrMeta+/');
			await expect(sheet).toBeVisible();
			expect(await axeViolations(page)).toEqual([]);
			await press('Escape');
			await expect(sheet).toBeHidden();
			await expect(script).toBeFocused();
		});
	}
);

// Story 2.9: on a phone, the toolbar's picker, opening above it, changes the element. Phones have no
// keyboard shortcuts to look up, and no Help menu.
test(
	'on a phone, I change an element with the toolbar’s picker',
	{ tag: '@F10' },
	async ({ page }, testInfo) => {
		test.skip(!testInfo.project.use.isMobile, 'Phones only: desktops are tested above.');
		const writer = scriptwriter(testInfo.project.name);
		await clearProjects(writer.email);
		const id = await addProject({ title: 'Signal Box', owner: writer.email, minutesAgo: 5 });
		const script = page.getByRole('textbox', { name: 'Script' });
		await signIn(page, writer, `/projects/${id}`);
		await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
		await script.click();
		await page.keyboard.type('the signalman');
		await expectElement(page, testInfo, 'Scene heading');

		const picker = page.getByRole('button', { name: 'Element: Scene heading' });
		await picker.tap();
		const current = page.getByRole('button', { name: /^Scene heading\b/ });
		await expect(current).toBeFocused();
		await expect(current).toHaveAttribute('aria-current', 'true');
		// Above the toolbar, at the bottom of the screen, and all of it on the screen.
		const list = current.locator('..');
		expect((await list.boundingBox())!.y + (await list.boundingBox())!.height).toBeLessThanOrEqual(
			(await picker.boundingBox())!.y
		);
		await expect(page.getByRole('button', { name: /^Scene heading\b/ })).toBeInViewport();
		await expect(page.getByRole('button', { name: /^Shot\b/ })).toBeInViewport();
		expect(await axeViolations(page)).toEqual([]);

		await page.getByRole('button', { name: /^Character\b/ }).tap();
		await expectElement(page, testInfo, 'Character');
		await expect(script).toBeFocused();
		await page.keyboard.type(' waits');
		await expect(script.locator('[data-type="character"]')).toHaveText('the signalman waits');
		await expect(page.getByRole('button', { name: 'Help' })).toBeHidden();
	}
);

// Story 2.5: auto-complete, picked with the keys on a desktop and by a tap on a phone.
test(
	'I pick a location and a time of day, and a character and their extension, from auto-complete',
	{ tag: '@F11' },
	async ({ page }, testInfo) => {
		const writer = scriptwriter(testInfo.project.name);
		await clearProjects(writer.email);
		const id = await addProject({ title: 'Harbour', owner: writer.email, minutesAgo: 5 });
		const script = page.getByRole('textbox', { name: 'Script' });
		const list = page.getByRole('listbox', { name: 'Suggestions' });
		const options = list.getByRole('option');
		const phone = Boolean(testInfo.project.use.isMobile);
		/** Makes the empty action line a character: Ctrl + 3, or on a phone the toolbar's Next. */
		const toCharacter = async () => {
			if (phone) await page.getByRole('button', { name: 'Next: Character' }).tap();
			else await page.keyboard.press('ControlOrMeta+3');
		};
		/** Picks a suggestion as the writer would: Enter or Tab on a desktop, a tap on a phone. */
		const pick = async (name: string, key: 'Enter' | 'Tab') => {
			if (phone) await list.getByRole('option', { name, exact: true }).tap();
			else {
				await expect(list.getByRole('option', { selected: true })).toHaveText(name);
				await page.keyboard.press(key);
			}
		};
		await signIn(page, writer, `/projects/${id}`);
		await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
		await expect(script).toBeFocused();

		await test.step('a scene heading is built from INT., a known location and a time of day', async () => {
			await page.keyboard.type('int. kitchen - day');
			await page.keyboard.press('Enter');
			await page.keyboard.type('Steam.');
			// Enter on an empty action line starts the next scene heading.
			await page.keyboard.press('Enter');
			await page.keyboard.press('Enter');
			await page.keyboard.type('i');
			await expect(list).toBeInViewport();
			await expect(options).toHaveText(['INT.', 'INT./EXT.']);
			await expect(script).toHaveAttribute('aria-controls', (await list.getAttribute('id'))!);
			expect(await axeViolations(page)).toEqual([]);
			await pick('INT.', 'Enter');
			await page.keyboard.type('k');
			await pick('KITCHEN', 'Tab');
			await page.keyboard.type('n');
			await pick('NIGHT', 'Enter');
			await expect(list).toBeHidden();
			await expect(script.locator('[data-type="sceneHeading"]').last()).toHaveText(
				'INT. KITCHEN - NIGHT'
			);
			await expect(script).toBeFocused();
		});

		// Phones make a character line with their toolbar's Next (story 2.9).
		await test.step("a character's name, then an extension, kept apart from the name", async () => {
			await page.keyboard.press('Enter');
			await toCharacter();
			await page.keyboard.type('maren');
			await page.keyboard.press('Enter');
			await page.keyboard.type('Ready?');
			await page.keyboard.press('Enter');
			await toCharacter();
			await page.keyboard.type('m');
			await expect(options).toHaveText(['MAREN']);
			await expect(page.getByText('1 suggestion', { exact: true })).toBeAttached();
			await pick('MAREN', 'Enter');
			await expect(options).toHaveText(['(V.O.)', '(O.S.)', "(CONT'D)"]);
			if (!phone) await page.keyboard.press('ArrowDown');
			await pick('(V.O.)', 'Enter');
			const line = script.locator('[data-type="character"]').last();
			await expect(line).toHaveText('MAREN');
			await expect(line).toHaveAttribute('data-extension', 'V.O.');
			await expect(list).toBeHidden();

			// Escape closes the list and leaves the typing as it is. Phones have no Escape key.
			if (phone) return;
			await page.keyboard.press('Enter');
			await page.keyboard.press('Enter');
			await page.keyboard.press('ControlOrMeta+3');
			await page.keyboard.type('m');
			await expect(list).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(list).toBeHidden();
			await expect(script).toBeFocused();
			await expect(script.locator('[data-type="character"]').last()).toHaveText('m');
		});
	}
);

// Story 2.8: undo and redo by keys and by the top bar's buttons, icons greyed out with nothing
// to undo or redo (owner's choice, 2026-12-23). One undo takes back a burst of typing, and a new
// line on its own. On phones, the buttons are in their toolbar (story 2.9).
test(
	'I undo and redo my changes, by keys or the buttons, and what I undo is saved',
	{ tag: '@F12' },
	async ({ page }, testInfo) => {
		const phone = Boolean(testInfo.project.use.isMobile);
		const writer = scriptwriter(testInfo.project.name);
		await clearProjects(writer.email);
		const id = await addProject({ title: 'Breakwater', owner: writer.email, minutesAgo: 5 });
		const script = page.getByRole('textbox', { name: 'Script' });
		const undo = page.getByRole('button', { name: 'Undo' });
		const redo = page.getByRole('button', { name: 'Redo' });
		const lines = script.locator('[data-type]');

		await test.step('with nothing written, both are greyed out, with their keys', async () => {
			await signIn(page, writer, `/projects/${id}`);
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			await expect(undo).toBeDisabled();
			await expect(redo).toBeDisabled();
			// Phones have no keys to show, or a pointer to show them.
			if (phone) return;
			await expect(undo).toHaveAttribute('title', /^Undo \((Ctrl\+Z|⌘Z)\)$/);
			await expect(redo).toHaveAttribute('title', /^Redo \((Ctrl\+Shift\+Z|⌘⇧Z)\)$/);
		});

		await test.step('Undo takes back the last line, then the new line', async () => {
			await script.click();
			await page.keyboard.type('int. lighthouse - night');
			await page.keyboard.press('Enter');
			await page.keyboard.type('Rain.');
			await expect(lines).toHaveText(['int. lighthouse - night', 'Rain.']);
			await undo.click();
			await expect(lines).toHaveText(['int. lighthouse - night', '']);
			// Back in the script, to type on.
			await expect(script).toBeFocused();
			await undo.click();
			await expect(lines).toHaveText(['int. lighthouse - night']);
			await expect(redo).toBeEnabled();
		});

		await test.step('Redo puts them back', async () => {
			await redo.click();
			await redo.click();
			await expect(lines).toHaveText(['int. lighthouse - night', 'Rain.']);
			await expect(redo).toBeDisabled();
		});

		await test.step('the keys do the same, where there are keys', async () => {
			if (phone) return;
			await page.keyboard.press('ControlOrMeta+z');
			await expect(lines).toHaveText(['int. lighthouse - night', '']);
			await page.keyboard.press('ControlOrMeta+Shift+z');
			await expect(lines).toHaveText(['int. lighthouse - night', 'Rain.']);
			await page.keyboard.press('ControlOrMeta+z');
			await page.keyboard.press('ControlOrMeta+y');
			await expect(lines).toHaveText(['int. lighthouse - night', 'Rain.']);
		});

		await test.step('what I undo is saved like any other change', async () => {
			await undo.click();
			await expect(lines).toHaveText(['int. lighthouse - night', '']);
			await expect(page.getByTestId('save-status')).toHaveText('Saved');
			await page.reload();
			await expect(lines).toHaveText(['int. lighthouse - night', '']);
			// The history starts afresh as the script opens.
			await expect(undo).toBeDisabled();
			await expect(redo).toBeDisabled();
		});
	}
);

// Story 2.11: bold, italic and underline, the script's only text styles. On a desktop they're
// buttons in the top bar; on a phone, where three more buttons would crowd the toolbar, they're
// toggles in a Text style menu that opens above, closing after a choice and going back to the
// script, like the element picker (owner's choice: a menu over a scrolling toolbar, since the
// toolbar's own popover can't scroll independently of it).
test(
	'I make text bold, italic and underlined, by buttons or keys, on the selection or what I type next',
	{ tag: '@F44' },
	async ({ page }, testInfo) => {
		const phone = Boolean(testInfo.project.use.isMobile);
		const writer = scriptwriter(testInfo.project.name);
		await clearProjects(writer.email);
		const id = await addProject({ title: 'Breakwater', owner: writer.email, minutesAgo: 5 });
		const script = page.getByRole('textbox', { name: 'Script' });

		/**
		 * Clicks a style's button: the top bar's directly, or the phone menu's toggle row. Waits for
		 * the script to have focus back, as toggling does, before anything after it runs.
		 */
		async function style(name: 'Bold' | 'Italic' | 'Underline') {
			if (phone) {
				const menu = page.getByRole('button', { name: 'Text style' });
				if ((await menu.getAttribute('aria-expanded')) !== 'true') await menu.click();
			}
			await page.getByRole('button', { name }).click();
			await expect(script).toBeFocused();
		}

		await signIn(page, writer, `/projects/${id}`);
		await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);

		await test.step('with nothing written, the buttons show as not pressed, with their keys', async () => {
			if (phone) {
				await page.getByRole('button', { name: 'Text style' }).click();
			}
			const bold = page.getByRole('button', { name: 'Bold' });
			await expect(bold).toHaveAttribute('aria-pressed', 'false');
			if (!phone) await expect(bold).toHaveAttribute('title', /^Bold \((Ctrl\+B|⌘B)\)$/);
			if (phone) await page.keyboard.press('Escape');
		});

		await test.step('styles the selection, shown pressed, all three together', async () => {
			await script.click();
			await page.keyboard.type('Thunder crashed.');
			await page.keyboard.press('Shift+Home');
			await style('Bold');
			await expect(script.locator('strong')).toHaveText('Thunder crashed.');
			// On a phone, choosing a style closes the menu, like the element picker; its pressed
			// state is checked above, before anything is written.
			if (!phone) {
				await expect(page.getByRole('button', { name: 'Bold' })).toHaveAttribute(
					'aria-pressed',
					'true'
				);
			}
			await style('Italic');
			await expect(script.locator('strong em, em strong')).toHaveText('Thunder crashed.');
			await style('Underline');
			await expect(script.locator('u')).toHaveText('Thunder crashed.');
			// Turning Bold back off leaves Italic and Underline.
			await style('Bold');
			await expect(script.locator('strong')).toHaveCount(0);
			await expect(script.locator('u em, em u')).toHaveText('Thunder crashed.');
		});

		await test.step('the keys do the same, where there are keys', async () => {
			if (phone) return;
			await page.keyboard.press('ControlOrMeta+a');
			await page.keyboard.press('ControlOrMeta+b');
			await expect(script.locator('strong')).toHaveCount(1);
			await page.keyboard.press('ControlOrMeta+b');
			await expect(script.locator('strong')).toHaveCount(0);
		});

		await test.step('styles the text typed next, with nothing selected', async () => {
			// Collapsed to the end: the previous step can leave the whole line selected.
			await page.keyboard.press('ArrowRight');
			await page.keyboard.press('Enter');
			await style('Bold');
			await page.keyboard.type('New.');
			await expect(script.locator('strong')).toHaveText('New.');
		});

		await test.step('axe passes with styled text', async () => {
			expect(await axeViolations(page)).toEqual([]);
		});

		await test.step('is saved like any other change', async () => {
			await expect(page.getByTestId('save-status')).toHaveText('Saved');
			await page.reload();
			await expect(script.locator('strong')).toHaveText('New.');
		});
	}
);

// Story 2.9: on a phone, the toolbar sits at the bottom, so the title keeps the top bar's room. An
// iPhone's own undo (shaking it) works too: the browser passes it on as a "historyUndo" input event.
test('on a phone, the toolbar sits at the bottom, the title keeps its room, and an iPhone’s own undo works', async ({
	page
}, testInfo) => {
	test.skip(!testInfo.project.use.isMobile, 'Phones only');
	const writer = scriptwriter(testInfo.project.name);
	await clearProjects(writer.email);
	const id = await addProject({ title: 'Breakwater', owner: writer.email, minutesAgo: 5 });
	const script = page.getByRole('textbox', { name: 'Script' });
	const title = page.getByRole('heading', { name: 'Breakwater' });
	const toolbar = page.getByRole('group', { name: 'Writing tools' });
	const lines = script.locator('[data-type]');
	const history = (inputType: 'historyUndo' | 'historyRedo') =>
		script.evaluate((el, inputType) => {
			el.dispatchEvent(
				new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true })
			);
		}, inputType);

	await signIn(page, writer, `/projects/${id}`);
	await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
	const box = (await toolbar.boundingBox())!;
	expect(box.y + box.height).toBeCloseTo(page.viewportSize()!.height, 0);
	expect(await title.evaluate((h) => h.scrollWidth <= h.clientWidth)).toBe(true);
	// The top bar's own Undo, Redo and element picker are hidden; the toolbar's are the only ones.
	await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(1);
	await expect(toolbar.getByRole('button', { name: 'Undo' })).toBeVisible();
	await expect(page.getByTestId('toolbar-element')).toBeHidden();

	await script.click();
	await page.keyboard.type('Rain.');
	await history('historyUndo');
	await expect(lines).toHaveText(['']);
	await history('historyRedo');
	await expect(lines).toHaveText(['Rain.']);
});

// Story 2.9: while the on-screen keyboard is open, the toolbar sits just above it, and the cursor
// stays in view above the toolbar. Phones in the test browsers have no on-screen keyboard, so this
// one is made as Safari on an iPhone and Chrome on Android show one: by shrinking the visual
// viewport, over the page. Where the page itself shrinks, as in Firefox on Android, the toolbar is
// at its bottom already.
test('on a phone, the toolbar rides above the keyboard, with the cursor in view above it', async ({
	page
}, testInfo) => {
	test.skip(!testInfo.project.use.isMobile, 'Phones only');
	const writer = scriptwriter(testInfo.project.name);
	await clearProjects(writer.email);
	const id = await addProject({ title: 'Breakwater', owner: writer.email, minutesAgo: 5 });
	const script = page.getByRole('textbox', { name: 'Script' });
	const undo = page.getByRole('group', { name: 'Writing tools' }).getByRole('button', {
		name: 'Undo'
	});
	/** Opens or closes a keyboard covering this many pixels at the bottom of the window. */
	const keyboard = (covered: number) =>
		page.evaluate((covered) => {
			const seen = window.visualViewport!;
			const height = document.documentElement.clientHeight - covered;
			Object.defineProperty(seen, 'height', { configurable: true, get: () => height });
			seen.dispatchEvent(new Event('resize'));
		}, covered);
	/** Where the cursor is drawn, top and bottom. */
	const cursor = () =>
		script.evaluate((element) => {
			type View = {
				state: { selection: { head: number } };
				coordsAtPos(pos: number): { top: number; bottom: number };
			};
			const { view } = (element as unknown as { editor: { view: View } }).editor;
			const { top, bottom } = view.coordsAtPos(view.state.selection.head);
			return { top, bottom };
		});
	const height = page.viewportSize()!.height;

	await signIn(page, writer, `/projects/${id}`);
	await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
	await expect(script).toBeFocused();
	// A long scene, with the cursor at its end, near the bottom of the screen.
	await paste(script, {
		'text/plain': Array.from({ length: 60 }, (_, i) => `Line ${i + 1}.`).join('\n')
	});
	await expect(script.locator('[data-type]').last()).toHaveText('Line 60.');

	await keyboard(350);
	await expect
		.poll(async () => {
			const box = (await undo.boundingBox())!;
			return box.y + box.height;
		})
		.toBeLessThanOrEqual(height - 350);
	const above = (await undo.boundingBox())!;
	// Just above it, not floating halfway up the screen.
	expect(above.y + above.height).toBeGreaterThan(height - 350 - 60);
	const toolbarTop = (await page.getByRole('group', { name: 'Writing tools' }).boundingBox())!.y;
	await expect.poll(async () => (await cursor()).bottom).toBeLessThanOrEqual(toolbarTop);
	expect((await cursor()).top).toBeGreaterThan(0);

	// Typing on, the cursor stays in view.
	await page.keyboard.press('Enter');
	await page.keyboard.type('The tide turns.');
	expect((await cursor()).bottom).toBeLessThanOrEqual(toolbarTop);

	await keyboard(0);
	await expect
		.poll(async () => {
			const box = (await undo.boundingBox())!;
			return box.y + box.height;
		})
		.toBeGreaterThan(height - 60);
});

// Owner's request (2026-12-20): one click must never lose work. With saving (story 2.6), leaving
// saves first and goes once the server has every change, asking only if that fails or takes over 3
// seconds (owner's choice, 2026-12-22). Saving is held up here by failing its requests.
test.describe('leaving', () => {
	test.use({ expectedProblems: [/^Request failed: .*\/api\/projects\/[^/]+\/script /] });

	test(
		'I am asked before leaving a script with unsaved changes, so one click never loses my work',
		{ tag: '@F47' },
		async ({ page }, testInfo) => {
			const writer = scriptwriter(testInfo.project.name);
			await clearProjects(writer.email);
			const id = await addProject({ title: 'Low Tide', owner: writer.email, minutesAgo: 5 });
			// A second project keeps the list from being empty after the delete: Firefox's page has
			// crashed while the accessibility check reads the empty list's welcome (open, see @F04).
			await addProject({ title: 'Keeper', owner: writer.email, minutesAgo: 50 });
			const script = page.getByRole('textbox', { name: 'Script' });
			const ask = page.getByRole('dialog', { name: 'Leave before saving?' });
			const phone = Boolean(testInfo.project.use.isMobile);
			/** Opens the project from the list, so Back goes to the list within the app. */
			const open = async (title = 'Low Tide') => {
				await page.getByRole('link', { name: title }).click();
				await expect(page).toHaveURL(new RegExp(`/projects/[^/]+$`));
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			};
			/** Leaves for the list as the writer would: "Your projects" on a desktop, Back on a phone. */
			const leave = async () => {
				if (phone) await page.goBack();
				else await page.getByRole('link', { name: 'Your projects' }).click();
			};
			const onList = () =>
				expect(page.getByRole('heading', { name: 'Your projects' })).toBeVisible();
			/** Saving fails, as if the server couldn't be reached, until `allowSaving`. */
			const SAVE = '**/api/projects/*/script';
			const blockSaving = () => page.route(SAVE, (route) => route.abort());
			const allowSaving = () => page.unroute(SAVE);

			await test.step('with nothing changed, it leaves without asking', async () => {
				await signIn(page, writer, '/');
				await page.waitForLoadState('networkidle');
				await open();
				await leave();
				await onList();
			});

			await test.step('with changes, it saves them and goes, without asking', async () => {
				await open();
				await script.click();
				await page.keyboard.type('int. lighthouse - night');
				// At once, before the usual pause in typing.
				await leave();
				await onList();
				await expect(ask).toBeHidden();
				await open();
				await expect(script).toHaveText('int. lighthouse - night');
				await expect(page.getByTestId('save-status')).toHaveText('Saved');
			});

			await test.step('when they can’t be saved, it asks, and Stay keeps them', async () => {
				await blockSaving();
				await script.click();
				await page.keyboard.press('End');
				await page.keyboard.type(' again');
				await leave();
				await expect(ask).toBeVisible();
				await expect(ask).toContainText(
					'Your latest changes haven’t reached the server yet. They’re kept on this device, and are sent when you next open this script here.'
				);
				await expect(ask.getByRole('button', { name: 'Stay' })).toBeFocused();
				expect(await axeViolations(page)).toEqual([]);
				await ask.getByRole('button', { name: 'Stay' }).click();
				await expect(ask).toBeHidden();
				await expect(page).toHaveURL(new RegExp(`/projects/${id}$`));
				await expect(script).toContainText('int. lighthouse - night again');
				// Escape stays too.
				await leave();
				await expect(ask).toBeVisible();
				await page.keyboard.press('Escape');
				await expect(ask).toBeHidden();
				await expect(page).toHaveURL(new RegExp(`/projects/${id}$`));
			});

			await test.step('closing or reloading the tab gets the browser’s own warning', async () => {
				const warned = page.waitForEvent('dialog');
				await page.close({ runBeforeUnload: true });
				const dialog = await warned;
				expect(dialog.type()).toBe('beforeunload');
				await dialog.dismiss();
				await expect(script).toContainText('int. lighthouse - night');
			});

			await test.step('Leave goes, and the changes are sent when I next open the script', async () => {
				await leave();
				await ask.getByRole('button', { name: 'Leave' }).click();
				await onList();
				await allowSaving();
				await open();
				await expect(script).toHaveText('int. lighthouse - night again');
				await expect(page.getByTestId('save-status')).toHaveText('Saved');
				await page.reload();
				await expect(script).toHaveText('int. lighthouse - night again');
				await leave();
				await onList();
			});

			// Found in CI (iPhone 14): the save of words typed just before, sent after the delete, was
			// refused, so the copy in Recently deleted lacked them. Delete now saves first.
			await test.step('deleting the project, once confirmed, saves first and does not ask', async () => {
				await open();
				const before = await savedVersion(id);
				await script.click();
				await page.keyboard.type('Draft');
				await page.getByRole('button', { name: 'Project actions for Low Tide' }).click();
				await page.getByRole('button', { name: 'Delete' }).click();
				await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
				await onList();
				await expect(ask).toBeHidden();
				expect(await savedVersion(id)).toBeGreaterThan(before);
				// The list says what was deleted, then drops it from the address, as in trash.e2e.ts.
				await expect(page.getByRole('status')).toHaveText('Deleted: Low Tide');
				await expect(page).toHaveURL(/\/$/);
				await expect(page.getByRole('link', { name: 'Keeper' })).toBeVisible();
			});

			// Found in review: the list's address after a delete (/?deleted=…) stays in the history,
			// and going Back to it from another project left without asking.
			await test.step('after a delete, Back from another project with changes still asks', async () => {
				await open('Keeper');
				await blockSaving();
				await script.click();
				await page.keyboard.type('Still here');
				await page.goBack();
				await expect(ask).toBeVisible();
				await ask.getByRole('button', { name: 'Stay' }).click();
				await expect(script).toContainText('Still here');
			});

			// Found in review: Leave, for a link that loads a whole new page (another site, or a file
			// such as robots.txt), did nothing, and then let the next way out go without asking.
			await test.step('Leave goes, even to a page outside the app', async () => {
				await page.evaluate(() => {
					const link = Object.assign(document.createElement('a'), { href: '/robots.txt' });
					link.textContent = 'A file';
					document.querySelector('main')!.append(link);
				});
				await page.getByRole('link', { name: 'A file' }).click();
				await expect(ask).toBeVisible();
				await ask.getByRole('button', { name: 'Leave' }).click();
				await expect(page).toHaveURL(/\/robots\.txt$/);
				// Back to the app, for the accessibility check every test ends with.
				await page.goto('/');
				await onList();
			});
		}
	);
});
