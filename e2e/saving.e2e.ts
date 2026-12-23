// Story 2.6: the script is saved as it's written, about a second after typing pauses, and the top
// bar says how saving is going. Changes that can't reach the server are kept on the device: going
// offline, the server having a problem, or the sign-in ending, which asks the writer to sign in
// again and brings them back to the same place. Someone taken off the project sends nothing, and
// their device copy is forgotten (threat T14). Each browser has its own writer (settings.ts), whose
// projects are cleared first.
//
// Story 2.7: every change is kept on the device before it's sent, so a reload or a crashed tab loses
// nothing, and changes made offline merge with another device's, any text the merge can't keep
// listed for the writer, after a snapshot of the server's copy is saved.
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { axeViolations, expect, test } from './fixtures';
import { pickGoogleAccount, signIn } from './google';
import { addProject, addScript, clearProjects, onDatabase } from './project-helpers';
import { autosaver, PARTNER } from './settings';

/** Saving's address, for any project. */
const SAVE = '**/api/projects/*/script';
/**
 * Problems the tests here cause on purpose, each one pattern: Playwright reads a second pattern in
 * the list as the option's settings. A save that failed (offline), or that the server answered 500.
 */
const SAVE_PROBLEMS =
	/^(?:Request failed: .*\/api\/projects\/[^/]+\/script |HTTP 500: .*\/api\/projects\/[^/]+\/script$)/;
/** A save answered 401 (signed out), or a project page that's "not found" once removed. */
const SIGN_IN_PROBLEMS =
	/^(?:HTTP 401: .*\/api\/projects\/[^/]+\/script|HTTP 404: .*\/projects\/[^/]+)$/;

/** The script's text as the editor has it, line by line. */
const lines = (script: Locator) =>
	script.evaluate((element) =>
		[...element.querySelectorAll('[data-type]')].map((line) => line.textContent)
	);

/**
 * Puts the cursor at the end of the script's last line, and waits until the editor knows it's there.
 * The editor reads where a click or End put the cursor a moment after the browser moves it, so a
 * key pressed straight after, as only a test can, would act where the cursor was before: Enter
 * split the first line at its start (found in testing, 4 runs in 5).
 */
async function toEnd(page: Page, line?: number) {
	const script = page.getByRole('textbox', { name: 'Script' });
	const lines = script.locator('[data-type]');
	await (line === undefined ? lines.last() : lines.nth(line)).click();
	await page.keyboard.press('End');
	await expect
		.poll(() =>
			script.evaluate((element, line) => {
				type Node = { nodeSize: number; childCount: number; child(i: number): Node };
				type State = { selection: { head: number }; doc: Node };
				const { state } = (element as unknown as { editor: { state: State } }).editor;
				const { doc } = state;
				const index = line ?? doc.childCount - 1;
				let end = 0;
				for (let i = 0; i <= index; i++) end += doc.child(i).nodeSize;
				return state.selection.head === end - 1;
			}, line)
		)
		.toBe(true);
}

/** Opens a project and waits until it's ready to type in. */
async function open(page: Page, id: string) {
	// Leaving a page still loading its data makes WebKit report errors (story 0.5; seen here on
	// the iPhone 14, leaving the project list).
	await page.waitForLoadState('networkidle');
	await page.goto(`/projects/${id}`);
	await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
	await expect(page.getByRole('textbox', { name: 'Script' })).toBeFocused();
}

/** Ends this browser's sign-in on the server, as an expired session would be. */
async function endSession(context: BrowserContext) {
	const cookie = (await context.cookies()).find((c) => c.name.endsWith('session_token'))!;
	const token = decodeURIComponent(cookie.value).split('.')[0]!;
	await onDatabase((sql) => sql`delete from sessions where token = ${token}`);
}

/**
 * The writer's copies of unsent changes kept in this browser (device-copy.ts): for each, its project
 * and its changes as JSON.
 */
const deviceCopies = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<{ project: string; steps: string }[]>((resolve) => {
				const request = indexedDB.open('cold-open', 1);
				request.onupgradeneeded = () =>
					request.result.createObjectStore('unsent', { keyPath: ['userId', 'projectId'] });
				request.onsuccess = () => {
					const all = request.result.transaction('unsent').objectStore('unsent').getAll();
					all.onsuccess = () => {
						request.result.close();
						resolve(
							(all.result as { projectId: string; steps: unknown[] }[]).map((copy) => ({
								project: copy.projectId,
								steps: JSON.stringify(copy.steps)
							}))
						);
					};
				};
			})
	);
/** The projects with copies kept in this browser. */
const copiedProjects = async (page: Page) => (await deviceCopies(page)).map((c) => c.project);

/** The script as the server has it, line by line. */
async function savedLines(page: Page, id: string): Promise<string[]> {
	const script = await page.evaluate(
		(id) => fetch(`/api/projects/${id}/script`).then((response) => response.json()),
		id
	);
	return (script as { doc: { content: { content?: { text: string }[] }[] } }).doc.content.map(
		(line) => (line.content ?? []).map((text) => text.text).join('')
	);
}

/** Another device of the writer's, signed in, with the project open: a browser of its own. */
async function otherDevice(browser: Browser, writer: Parameters<typeof signIn>[1], id: string) {
	const context = await browser.newContext();
	const page = await context.newPage();
	await signIn(page, writer, `/projects/${id}`);
	await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
	await expect(page.getByRole('textbox', { name: 'Script' })).toBeFocused();
	return { context, page };
}

/**
 * Cuts this browser's connection once the page has everything it was loading, such as the script's
 * fonts, which would otherwise fail, as they should, and be reported.
 */
async function goOffline(page: Page) {
	await page.waitForLoadState('networkidle');
	await page.evaluate(() => document.fonts.ready);
	await page.context().setOffline(true);
}

/** Removes a whole line from the script in the editor, as selecting it and deleting would. */
const removeLine = (page: Page, line: number) =>
	page.getByRole('textbox', { name: 'Script' }).evaluate((element, line) => {
		type Node = { nodeSize: number; child(i: number): Node };
		type Editor = {
			state: { doc: Node };
			commands: { deleteRange(range: { from: number; to: number }): boolean };
		};
		const { editor } = element as unknown as { editor: Editor };
		let from = 0;
		for (let i = 0; i < line; i++) from += editor.state.doc.child(i).nodeSize;
		editor.commands.deleteRange({ from, to: from + editor.state.doc.child(line).nodeSize });
	}, line);

test.describe('saving', () => {
	test.use({ expectedProblems: [SAVE_PROBLEMS] });

	test(
		'my script is saved as I write, and the top bar says how saving is going',
		{ tag: '@F13' },
		async ({ page, context }, testInfo) => {
			const writer = autosaver(testInfo.project.name);
			await clearProjects(writer.email);
			const id = await addProject({ title: 'Low Tide', owner: writer.email, minutesAgo: 5 });
			await addProject({ title: 'Older', owner: writer.email, minutesAgo: 1 });
			const script = page.getByRole('textbox', { name: 'Script' });
			const status = page.getByTestId('save-status');
			const announced = page.getByRole('status');

			await test.step('it opens saved, and saves a moment after I stop typing', async () => {
				await signIn(page, writer, `/projects/${id}`);
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				await expect(status).toHaveText('Saved');
				await expect(script).toBeFocused();
				await page.keyboard.type('int. lighthouse - night');
				await expect(status).toHaveText('Saving…');
				await expect(status).toHaveText('Saved');
				// Routine saving isn't read out over the writer's typing.
				await expect(announced).toHaveText('');
			});

			await test.step('reopened, it’s as I left it, and it’s at the top of my list', async () => {
				await page.goto('/');
				await expect(page.getByRole('link', { name: 'Low Tide' })).toBeVisible();
				const titles = await page.getByRole('heading', { level: 2 }).allTextContents();
				expect(titles.indexOf('Low Tide')).toBeLessThan(titles.indexOf('Older'));
				await open(page, id);
				expect(await lines(script)).toEqual(['int. lighthouse - night']);
				await expect(status).toHaveText('Saved');
			});

			await test.step('offline, it’s saved on this device, and sent when I’m back online', async () => {
				await toEnd(page);
				await page.keyboard.press('Enter');
				await context.setOffline(true);
				await page.keyboard.type('The lamp turns.');
				await expect(status).toHaveText('Offline – saved on this device');
				await context.setOffline(false);
				await expect(status).toHaveText('Saved');
				await open(page, id);
				expect(await lines(script)).toEqual(['int. lighthouse - night', 'The lamp turns.']);
			});

			await test.step('if the server has a problem, it says so, tries again, and saves', async () => {
				let failures = 1;
				await page.route(SAVE, (route) =>
					failures-- > 0 ? route.fulfill({ status: 500 }) : route.continue()
				);
				await toEnd(page);
				await page.keyboard.type(' Again.');
				await expect(status).toHaveText('Couldn’t save – trying again');
				// A problem is read out, politely, and so is its end.
				await expect(announced).toHaveText('Couldn’t save – trying again');
				await expect(status).toHaveText('Saved');
				await expect(announced).toHaveText('Saved');
				await page.unroute(SAVE);
				await open(page, id);
				expect(await lines(script)).toEqual(['int. lighthouse - night', 'The lamp turns. Again.']);
			});
		}
	);
});

test.describe('in two tabs', () => {
	test.use({ expectedProblems: [SAVE_PROBLEMS] });

	test(
		'one tab edits my script at a time, and the other can take over with every change',
		{ tag: '@F13' },
		async ({ page, context }, testInfo) => {
			const writer = autosaver(testInfo.project.name);
			await clearProjects(writer.email);
			const id = await addProject({ title: 'Low Tide', owner: writer.email, minutesAgo: 5 });
			await signIn(page, writer, `/projects/${id}`);
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			const script = (tab: Page) => tab.getByRole('textbox', { name: 'Script' });
			const editHere = (tab: Page) => tab.getByRole('button', { name: 'Edit here' });
			await expect(script(page)).toBeFocused();
			await page.keyboard.type('First tab.');
			const second = await context.newPage();

			await test.step('a second tab says the script is open in another', async () => {
				await second.goto(`/projects/${id}`);
				await expect(second.getByRole('heading', { name: 'Open in another tab' })).toBeVisible();
				await expect(script(second)).toHaveCount(0);
				await expect(second.getByTestId('save-status')).toHaveCount(0);
				await expect(editHere(second)).toBeFocused();
				expect(await axeViolations(second)).toEqual([]);
			});

			await test.step('Edit here takes over, once the first tab has saved what it had', async () => {
				await editHere(second).click();
				await expect(script(second)).toHaveText('First tab.');
				await expect(second.getByTestId('save-status')).toHaveText('Saved');
				await expect(
					page.getByRole('heading', { name: 'Now being edited in another tab' })
				).toBeVisible();
				await expect(script(page)).toHaveCount(0);
				await toEnd(second);
				await second.keyboard.type(' Second tab.');
			});

			await test.step('offline, the changes go over on this device', async () => {
				await context.setOffline(true);
				await expect(second.getByTestId('save-status')).toHaveText(
					'Offline – saved on this device'
				);
				await editHere(page).click();
				await expect(script(page)).toHaveText('First tab. Second tab.');
				await expect(script(second)).toHaveCount(0);
				await context.setOffline(false);
				await expect(page.getByTestId('save-status')).toHaveText('Saved');
				await page.reload();
				await expect(script(page)).toHaveText('First tab. Second tab.');
			});
		}
	);
});

test(
	'a copy on this device that can’t be rebuilt doesn’t stop my script opening as saved',
	{ tag: '@F13' },
	async ({ page }, testInfo) => {
		// Found in code review: rebuilding the editor from such a copy threw, and the page never
		// showed the script.
		const writer = autosaver(testInfo.project.name);
		await clearProjects(writer.email);
		const id = await addProject({ title: 'Low Tide', owner: writer.email, minutesAgo: 5 });
		await addScript(id, ['Kept on the server.']);
		const [{ userId }] = await onDatabase(
			(sql) =>
				sql<{ userId: string }[]>`select id as "userId" from users where email = ${writer.email}`
		);
		await signIn(page, writer);
		await page.waitForLoadState('networkidle');
		// A change that doesn't apply to the script it was kept with, as if only partly written.
		await page.evaluate(
			(copy) =>
				new Promise<void>((resolve, reject) => {
					const request = indexedDB.open('cold-open', 1);
					request.onupgradeneeded = () =>
						request.result.createObjectStore('unsent', { keyPath: ['userId', 'projectId'] });
					request.onsuccess = () => {
						const tx = request.result.transaction('unsent', 'readwrite');
						tx.objectStore('unsent').put(copy);
						tx.oncomplete = () => {
							request.result.close();
							resolve();
						};
						tx.onerror = () => reject(tx.error);
					};
				}),
			{
				userId,
				projectId: id,
				doc: JSON.stringify({
					type: 'doc',
					content: [{ type: 'element', attrs: { type: 'action' } }]
				}),
				version: 0,
				clientID: 'old',
				steps: [{ stepType: 'replace', from: 50, to: 60 }],
				selection: { anchor: 1, head: 1 }
			}
		);
		await open(page, id);
		const script = page.getByRole('textbox', { name: 'Script' });
		expect(await lines(script)).toEqual(['Kept on the server.']);
		await expect(page.getByTestId('save-status')).toHaveText('Saved');
	}
);

test.describe('offline writing and recovery (story 2.7)', () => {
	test.use({ expectedProblems: [SAVE_PROBLEMS] });

	test(
		'nothing is lost if the page reloads or the tab crashes before a save',
		{ tag: '@F15' },
		async ({ page, context, browserName }, testInfo) => {
			test.slow();
			const writer = autosaver(testInfo.project.name);
			await clearProjects(writer.email);
			const id = await addProject({ title: 'Low Tide', owner: writer.email, minutesAgo: 5 });
			await addScript(id, ['Kept on the server.']);
			const script = page.getByRole('textbox', { name: 'Script' });
			const status = page.getByTestId('save-status');
			await signIn(page, writer, `/projects/${id}`);
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);

			await test.step('each change is on this device before it’s sent', async () => {
				// Saves don't reach the server: each is answered as a network failure would be, after
				// noting what the device had kept by then.
				const keptWhenSent: string[][] = [];
				await page.route(SAVE, async (route) => {
					if (route.request().method() !== 'POST') return route.continue();
					keptWhenSent.push((await deviceCopies(page)).map((copy) => copy.steps));
					await route.abort();
				});
				await toEnd(page);
				await page.keyboard.type(' One.');
				await expect.poll(() => keptWhenSent.length).toBeGreaterThan(0);
				expect(JSON.parse(keptWhenSent[0]![0]!)).toHaveLength(' One.'.length);
			});

			await test.step('reloaded, every change is there, and saves', async () => {
				await page.reload();
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				expect(await lines(script)).toEqual(['Kept on the server. One.']);
				await page.unroute(SAVE);
				await expect(status).toHaveText('Saved');
				expect(await savedLines(page, id)).toEqual(['Kept on the server. One.']);
			});

			await test.step('typed just before the tab crashes, it’s there when I reopen', async () => {
				await expect(script).toBeFocused();
				await toEnd(page);
				// Typed, and the tab gone well before the save a second later.
				await page.keyboard.type(' Two.');
				await expect.poll(async () => (await deviceCopies(page)).length).toBe(1);
				if (browserName === 'chromium') {
					const crashed = page.waitForEvent('crash');
					const cdp = await context.newCDPSession(page);
					// The answer never comes: the tab is gone.
					void cdp.send('Page.crash').catch(() => {});
					await crashed;
				} else {
					// Other browsers can't be made to crash: the tab is closed with no warning.
					await page.close({ runBeforeUnload: false });
				}
				const reopened = await context.newPage();
				await open(reopened, id);
				expect(await lines(reopened.getByRole('textbox', { name: 'Script' }))).toEqual([
					'Kept on the server. One. Two.'
				]);
				await expect(reopened.getByTestId('save-status')).toHaveText('Saved');
				expect(await savedLines(reopened, id)).toEqual(['Kept on the server. One. Two.']);
				expect(await copiedProjects(reopened)).toEqual([]);
				expect(await axeViolations(reopened)).toEqual([]);
			});
		}
	);

	test(
		'I keep writing offline, close the tab, and it all syncs when I’m back',
		{ tag: '@F14' },
		async ({ page, context }, testInfo) => {
			const writer = autosaver(testInfo.project.name);
			await clearProjects(writer.email);
			const id = await addProject({ title: 'Low Tide', owner: writer.email, minutesAgo: 5 });
			const script = page.getByRole('textbox', { name: 'Script' });
			const status = page.getByTestId('save-status');
			await signIn(page, writer, `/projects/${id}`);
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			await expect(script).toBeFocused();

			await goOffline(page);
			await page.keyboard.type('int. ferry - night');
			await page.keyboard.press('Enter');
			await page.keyboard.type('Rain on the deck.');
			await expect(status).toHaveText('Offline – saved on this device');
			await page.close({ runBeforeUnload: false });

			await context.setOffline(false);
			const reopened = await context.newPage();
			await open(reopened, id);
			expect(await lines(reopened.getByRole('textbox', { name: 'Script' }))).toEqual([
				'int. ferry - night',
				'Rain on the deck.'
			]);
			await expect(reopened.getByTestId('save-status')).toHaveText('Saved');
			expect(await savedLines(reopened, id)).toEqual(['int. ferry - night', 'Rain on the deck.']);
			expect(await axeViolations(reopened)).toEqual([]);
		}
	);

	test(
		'what I write offline merges with changes from another device, and I’m shown what couldn’t be kept',
		{ tag: '@F16' },
		async ({ page, context, browser, browserName }, testInfo) => {
			const writer = autosaver(testInfo.project.name);
			await clearProjects(writer.email);
			const id = await addProject({ title: 'Low Tide', owner: writer.email, minutesAgo: 5 });
			await addScript(id, ['Line one.', 'Line two.', 'Line three.']);
			const script = page.getByRole('textbox', { name: 'Script' });
			const status = page.getByTestId('save-status');
			const notice = page.getByRole('region', { name: /^Merged/ });
			if (browserName === 'chromium')
				await context.grantPermissions(['clipboard-read', 'clipboard-write']);
			await signIn(page, writer, `/projects/${id}`);
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);

			await test.step('offline, I add to two lines', async () => {
				await goOffline(page);
				await toEnd(page, 0);
				await page.keyboard.type(' Mine.');
				await toEnd(page, 1);
				await page.keyboard.type(' Also mine.');
				await expect(status).toHaveText('Offline – saved on this device');
			});

			const other = await otherDevice(browser, writer, id);
			await test.step('meanwhile, on another device, a line is removed and another added to', async () => {
				await removeLine(other.page, 1);
				await toEnd(other.page);
				await other.page.keyboard.type(' Theirs.');
				await expect(other.page.getByTestId('save-status')).toHaveText('Saved');
			});

			await test.step('back online, both merge, and I’m told what couldn’t be kept', async () => {
				await context.setOffline(false);
				await expect(status).toHaveText('Saved');
				expect(await lines(script)).toEqual(['Line one. Mine.', 'Line three. Theirs.']);
				await expect(notice).toBeVisible();
				await expect(notice.getByRole('heading')).toHaveText(
					'Merged – 1 piece of your text couldn’t be kept'
				);
				await expect(notice).toContainText(
					'It was in lines deleted elsewhere while you wrote, so it’s not in the script. A copy of the script from before the merge was saved.'
				);
				await expect(notice.getByRole('listitem')).toHaveText([/^“ Also mine\.”\s*Copy/]);
				await expect(page.getByRole('status')).toHaveText(
					'Saved. Merged – 1 piece of your text couldn’t be kept'
				);
				// Risk R12: here, Playwright's Firefox crashes the page in every accessibility check
				// (17 runs in 17), though the page is fine for as long as it's left, and the same notice
				// in a fresh page passes. The other browsers check the notice; Firefox checks the page
				// once it's closed, when the test ends.
				if (browserName !== 'firefox') expect(await axeViolations(page)).toEqual([]);
				// The server kept a snapshot from before the merge, with what it lost.
				const snapshots = await onDatabase(
					(sql) =>
						sql<{ lost: string[]; doc: { content: { content?: { text: string }[] }[] } }[]>`
							select lost, doc from revisions where project_id = ${id}`
				);
				expect(snapshots.map((s) => s.lost)).toEqual([[' Also mine.']]);
				expect(
					snapshots[0]!.doc.content.map((line) => line.content?.map((t) => t.text).join(''))
				).toEqual(['Line one.', 'Line three. Theirs.']);
			});

			await test.step('I can copy it, and close the notice', async () => {
				const copy = notice.getByRole('listitem').getByRole('button');
				await expect(copy).toHaveAccessibleName('Copy “ Also mine.”');
				await copy.click();
				if (browserName === 'chromium') {
					await expect(copy).toHaveText(/^Copied/);
					expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(' Also mine.');
				}
				await notice.getByRole('button', { name: 'Close' }).click();
				await expect(notice).toBeHidden();
			});

			await test.step('the other device has the same script', async () => {
				await other.page.reload();
				await expect(other.page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				expect(await lines(other.page.getByRole('textbox', { name: 'Script' }))).toEqual([
					'Line one. Mine.',
					'Line three. Theirs.'
				]);
				await other.context.close();
			});
		}
	);

	test(
		'after a long time offline, my changes still merge once the server has tidied away the ones in between',
		{ tag: '@F16' },
		async ({ page, context, browser }, testInfo) => {
			const writer = autosaver(testInfo.project.name);
			await clearProjects(writer.email);
			const id = await addProject({ title: 'Low Tide', owner: writer.email, minutesAgo: 5 });
			await addScript(id, ['Line one.', 'Line two.']);
			const script = page.getByRole('textbox', { name: 'Script' });
			await signIn(page, writer, `/projects/${id}`);
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			await goOffline(page);
			await toEnd(page, 0);
			await page.keyboard.type(' Mine.');
			await expect(page.getByTestId('save-status')).toHaveText('Offline – saved on this device');

			const other = await otherDevice(browser, writer, id);
			await toEnd(other.page);
			await other.page.keyboard.type(' Theirs.');
			await expect(other.page.getByTestId('save-status')).toHaveText('Saved');
			await other.context.close();
			// The server folds its changes into its saved copy, and keeps none of them, as it does
			// after many more changes than a test can make.
			await onDatabase(async (sql) => {
				const [{ version }] = await sql<{ version: number }[]>`
					select version from scripts where project_id = ${id}`;
				const doc = {
					type: 'doc',
					content: ['Line one.', 'Line two. Theirs.'].map((text) => ({
						type: 'element',
						attrs: { type: 'action', extension: null },
						content: [{ type: 'text', text }]
					}))
				};
				await sql`update scripts set doc = ${sql.json(doc)}, saved_version = ${version}
					where project_id = ${id}`;
				await sql`delete from script_changes where project_id = ${id}`;
			});

			await context.setOffline(false);
			await expect(page.getByTestId('save-status')).toHaveText('Saved');
			expect(await lines(script)).toEqual(['Line one. Mine.', 'Line two. Theirs.']);
			expect(await savedLines(page, id)).toEqual(['Line one. Mine.', 'Line two. Theirs.']);
			await expect(page.getByRole('region', { name: /^Merged/ })).toHaveCount(0);
			const snapshots = await onDatabase(
				(sql) => sql`select 1 from revisions where project_id = ${id}`
			);
			expect(snapshots).toHaveLength(1);
		}
	);
});

test.describe('when my sign-in ends', () => {
	test.use({ expectedProblems: [SIGN_IN_PROBLEMS] });

	test(
		'my changes wait on this device, and save once I sign in again, back where I was',
		{ tag: '@F48' },
		async ({ page, context }, testInfo) => {
			const writer = autosaver(testInfo.project.name);
			await clearProjects(writer.email);
			const id = await addProject({ title: 'Low Tide', owner: writer.email, minutesAgo: 5 });
			const script = page.getByRole('textbox', { name: 'Script' });
			const status = page.getByTestId('save-status');
			const ask = page.getByRole('dialog', { name: 'Sign in to keep saving' });

			await test.step('I write, and it’s saved', async () => {
				await signIn(page, writer, `/projects/${id}`);
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				await expect(script).toBeFocused();
				await page.keyboard.type('ext. dock - day');
				await expect(status).toHaveText('Saved');
			});

			await test.step('my sign-in ends while I write: I’m asked to sign in again', async () => {
				await endSession(context);
				await page.keyboard.press('Enter');
				await page.keyboard.type('Gulls wheel');
				await expect(ask).toBeVisible();
				await expect(ask).toContainText(
					'Your sign-in has ended. Your changes are kept on this device, and save once you’re signed in again.'
				);
				await expect(ask.getByRole('button', { name: 'Sign in with Google' })).toBeFocused();
				await expect(status).toHaveText('Signed out – saved on this device');
				await expect(page.getByRole('status')).toHaveText('Signed out – saved on this device');
				expect(await axeViolations(page)).toEqual([]);
			});

			await test.step('I can close it and keep writing, still kept on this device', async () => {
				await page.keyboard.press('Escape');
				await expect(ask).toBeHidden();
				const [before] = await deviceCopies(page);
				await toEnd(page);
				await page.keyboard.type(' overhead');
				await expect(status).toHaveText('Signed out – saved on this device');
				// Each letter is a change of its own, kept at once.
				await expect
					.poll(async () => (await deviceCopies(page)).map((c) => JSON.parse(c.steps).length))
					.toEqual([JSON.parse(before!.steps).length + ' overhead'.length]);
			});

			await test.step('signing in again brings me back to the same place, and it all saves', async () => {
				// Reloading sends a signed-out writer to sign in, coming back here.
				await page.reload();
				await page.getByRole('button', { name: 'Sign in with Google' }).click();
				await expect(page).toHaveURL(new RegExp(`/projects/${id}$`));
				await expect(status).toHaveText('Saved');
				expect(await lines(script)).toEqual(['ext. dock - day', 'Gulls wheel overhead']);
				await expect(script).toBeFocused();
				await page.keyboard.type('.');
				await expect(status).toHaveText('Saved');
				await open(page, id);
				expect(await lines(script)).toEqual(['ext. dock - day', 'Gulls wheel overhead.']);
				expect(await copiedProjects(page)).toEqual([]);
			});

			await test.step('or straight from the dialog', async () => {
				await endSession(context);
				await toEnd(page);
				await page.keyboard.type(' Waves.');
				await expect(ask).toBeVisible();
				await ask.getByRole('button', { name: 'Sign in with Google' }).click();
				await expect(page).toHaveURL(new RegExp(`/projects/${id}$`));
				await expect(status).toHaveText('Saved');
				expect(await lines(script)).toEqual(['ext. dock - day', 'Gulls wheel overhead. Waves.']);
			});
		}
	);

	test(
		'taken off the project meanwhile, nothing is sent, and the device forgets my copy (T14)',
		{ tag: '@F48' },
		async ({ page, context }, testInfo) => {
			const owner = autosaver(testInfo.project.name);
			await clearProjects(owner.email);
			const title = `Shared ${testInfo.project.name}`;
			const id = await addProject({
				title,
				owner: owner.email,
				coWriter: PARTNER.email,
				minutesAgo: 5
			});
			const script = page.getByRole('textbox', { name: 'Script' });

			await signIn(page, PARTNER, `/projects/${id}`);
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			await expect(script).toBeFocused();
			await endSession(context);
			await page.keyboard.type('Not theirs to keep');
			await expect(page.getByRole('dialog', { name: 'Sign in to keep saving' })).toBeVisible();
			expect(await copiedProjects(page)).toEqual([id]);

			// The owner takes them off the project before they sign in again.
			await onDatabase(
				(sql) => sql`delete from project_members where project_id = ${id} and role = 'co-writer'`
			);
			await pickGoogleAccount(page, PARTNER);
			await page.getByRole('button', { name: 'Sign in with Google' }).click();
			await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
			await page.goto('/');
			await expect(page.getByRole('heading', { name: 'Your projects' })).toBeVisible();
			await expect.poll(() => copiedProjects(page)).toEqual([]);
			const saved = await onDatabase((sql) => sql`select 1 from scripts where project_id = ${id}`);
			expect(saved).toHaveLength(0);
		}
	);
});
