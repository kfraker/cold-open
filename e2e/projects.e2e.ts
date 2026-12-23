// Story 1.5: the project list, story 1.6: creating a project, and story 1.7: renaming and
// duplicating one. Each browser has its own writers (settings.ts), whose projects are cleared
// first. The list's are set up straight in the tests' throwaway database (project-helpers.ts), so
// their edit times can be chosen. Threat T1: someone else's project is "not
// found", like one that doesn't exist.
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { axeViolations, expect, test } from './fixtures';
import { signIn } from './google';
import {
	addProject,
	addScript,
	clearProjects,
	holdAction,
	onDatabase,
	savedTitle,
	settle
} from './project-helpers';
import { creator, E2E_SETTINGS, lister, PARTNER, reviser } from './settings';

// Tokyo has no daylight saving, so 72 hours is always 3 calendar days (found in review, PR #47),
// and it isn't UTC, so the dates are seen moving to the browser's time zone.
test.use({ timezoneId: 'Asia/Tokyo' });

test(
	'I see my projects and those shared with me, newest first, or a welcome when there are none',
	{ tag: '@F04' },
	async ({ page, browserName }, testInfo) => {
		const writer = lister(testInfo.project.name);
		await clearProjects(writer.email);

		await test.step('with no projects, a welcome and a way to start one', async () => {
			await signIn(page, writer);
			await expect(page).toHaveTitle('Your projects · Cold Open');
			await expect(page.getByRole('heading', { level: 1, name: 'Your projects' })).toBeVisible();
			await expect(
				page.getByRole('heading', { level: 2, name: 'Your first script starts here' })
			).toBeVisible();
			await expect(page.getByRole('listitem')).toHaveCount(0);
			expect(await axeViolations(page)).toEqual([]);
			await settle(page);
			await page.getByRole('link', { name: 'New project' }).click();
			await expect(page.getByRole('heading', { level: 1, name: 'New project' })).toBeVisible();
		});

		await addProject({ title: 'Pilot', owner: writer.email, minutesAgo: 60 * 24 * 10 });
		await addProject({ title: 'The Heist', owner: writer.email, pageCount: 14, minutesAgo: 30 });
		await addProject({ title: 'One Pager', owner: writer.email, pageCount: 1, minutesAgo: 0 });
		await addProject({
			title: 'Night Shift',
			owner: PARTNER.email,
			coWriter: writer.email,
			pageCount: 92,
			minutesAgo: 60 * 72
		});
		// Not shared with this writer, so not on their list.
		await addProject({ title: 'Secret Draft', owner: PARTNER.email, minutesAgo: 1 });

		const cards = page.getByRole('listitem');
		await test.step('my projects and shared ones, last edited first', async () => {
			await settle(page);
			await page.goto('/');
			await expect(cards.getByRole('heading', { level: 2 })).toHaveText([
				'One Pager',
				'The Heist',
				'Night Shift',
				'Pilot'
			]);
			await expect(cards.nth(0)).toContainText('Feature screenplay · 1 page');
			await expect(cards.nth(0)).toContainText('Edited just now');
			await expect(cards.nth(1)).toContainText('Feature screenplay · 14 pages');
			await expect(cards.nth(1)).toContainText(/Edited \d+ minutes ago/);
			await expect(cards.nth(2)).toContainText('Feature screenplay · 92 pages');
			await expect(cards.nth(2)).toContainText('Edited 3 days ago');
			await expect(cards.nth(3)).toContainText(/Edited [A-Z][a-z]{2} \d{1,2}(, \d{4})?,/);
			// Only the shared one names its owner.
			await expect(page.getByText(/^Shared by/)).toHaveCount(1);
			await expect(cards.nth(2).getByText('Shared by Test Partner')).toBeVisible();
			expect(await axeViolations(page)).toEqual([]);
		});

		await test.step('one card per row on a phone, several on a desktop', async () => {
			const [first, second] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];
			if (testInfo.project.use.isMobile) expect(second!.y).toBeGreaterThan(first!.y);
			else expect(second!.y).toBe(first!.y);
		});

		await test.step("a device clock a day out doesn't change how long ago", async () => {
			// Found in review (PR #47): the browser's clock was compared with the server's edit times.
			await page.clock.install({ time: Date.now() + 24 * 60 * 60 * 1000 });
			await settle(page);
			await page.reload();
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			await expect(cards.nth(1)).toContainText(/Edited \d+ minutes ago/);
		});

		await test.step('by keyboard: the full date shows, and Enter opens the project', async () => {
			const heist = cards.nth(1);
			const fullDate = heist.locator('.full-date');
			await expect(fullDate).toHaveText(/^,\s[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2}\s[AP]M$/);
			// Hidden by clipping, so screen readers still read it (Playwright calls that visible).
			await expect(fullDate).toHaveCSS('clip-path', /inset/);
			await heist.getByRole('link', { name: 'The Heist' }).focus();
			// Tab back and forth to it. Safari moves between links only with Option+Tab (or a setting),
			// which Playwright's WebKit doesn't follow, so there the link is focused directly.
			if (browserName !== 'webkit') {
				await page.keyboard.press('Shift+Tab');
				await page.keyboard.press('Tab');
			}
			await expect(heist.getByRole('link', { name: 'The Heist' })).toBeFocused();
			await expect(fullDate).toHaveCSS('clip-path', 'none');
			// Escape closes it (WCAG 1.4.13; found in review, PR #47).
			await page.keyboard.press('Escape');
			await expect(fullDate).toHaveCSS('clip-path', /inset/);
			await expect(heist.getByRole('link', { name: 'The Heist' })).toBeFocused();
			await page.keyboard.press('Enter');
			await expect(page.getByRole('heading', { level: 1, name: 'The Heist' })).toBeVisible();
			await expect(page).toHaveTitle('The Heist · Cold Open');
		});
	}
);

test.describe('creating a project', () => {
	// A refused title comes back as "400 Bad Request", with the form and its message.
	test.use({ expectedProblems: [/^HTTP 400: .*\/projects\/new$/] });

	test(
		'I create a project with a title and script type, and it opens',
		{ tag: '@F05' },
		async ({ page }, testInfo) => {
			const writer = creator(testInfo.project.name);
			await clearProjects(writer.email);
			const title = page.getByRole('textbox', { name: 'Title' });
			const screenplay = page.getByRole('radio', { name: /^Feature screenplay/ });

			await test.step('"New project" asks for a title, with the cursor in it, and a type', async () => {
				await signIn(page, writer);
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				await settle(page);
				await page.getByRole('link', { name: 'New project' }).click();
				await expect(page).toHaveTitle('New project · Cold Open');
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				await expect(title).toBeFocused();
				await expect(title).toHaveValue('');
				// Only the types available so far, the first already chosen.
				await expect(
					page.getByRole('group', { name: 'Script type' }).getByRole('radio')
				).toHaveCount(1);
				await expect(screenplay).toBeChecked();
				expect(await axeViolations(page)).toEqual([]);
			});

			await test.step('Cancel goes back to my projects', async () => {
				await settle(page);
				await page.getByRole('link', { name: 'Cancel' }).click();
				await expect(page.getByRole('heading', { level: 1, name: 'Your projects' })).toBeVisible();
				await settle(page);
				await page.getByRole('link', { name: 'New project' }).click();
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			});

			await test.step('a blank title is refused, with a message beside the field', async () => {
				for (const blank of ['', '   ']) {
					await title.fill(blank);
					await settle(page);
					await page.getByRole('button', { name: 'Create project' }).click();
					await expect(title).toHaveAccessibleDescription('Give your project a title.');
					await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
					await expect(title).toHaveAttribute('aria-invalid', 'true');
					await expect(title).toBeFocused();
					await expect(page).toHaveURL(/\/projects\/new$/);
				}
				expect(await axeViolations(page)).toEqual([]);
			});

			// Found in review (PR #50): the type's message was on the group, not read at the choice.
			await test.step("a type that isn't available is refused, with the message at the choice", async () => {
				await title.fill('Pilot');
				await screenplay.evaluate((radio: HTMLInputElement) => (radio.value = 'sitcom'));
				await settle(page);
				await page.getByRole('button', { name: 'Create project' }).click();
				await expect(screenplay).toHaveAccessibleDescription('Choose a script type.');
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				await expect(screenplay).toBeFocused();
				await expect(screenplay).toBeChecked();
				await expect(title).toHaveValue('Pilot');
				await expect(title).not.toHaveAttribute('aria-invalid');
				expect(await axeViolations(page)).toEqual([]);
			});

			await test.step('a title, then Enter, creates it once and opens it as mine', async () => {
				// Sending is caught on the page, to see that once it's sent the button is off and a second
				// Enter or click sends nothing more, so it can't be created twice (found in review, PR #50).
				const create = page.getByRole('button', { name: 'Create project' });
				await page.evaluate(() => {
					const sent = { count: 0 };
					Object.assign(window, { sent });
					window.addEventListener('submit', (event) => {
						sent.count += 1;
						event.preventDefault();
					});
				});
				await title.fill('  The Long Night  ');
				await title.press('Enter');
				await expect(create).toBeDisabled();
				await title.press('Enter');
				await create.click({ force: true });
				expect(
					await page.evaluate(() => (window as unknown as { sent: { count: number } }).sent.count)
				).toBe(1);
				// Then on its way for real.
				await settle(page);
				await page.locator('form.new-project').evaluate((form: HTMLFormElement) => form.submit());
				await expect(page.getByRole('heading', { level: 1, name: 'The Long Night' })).toBeVisible();
				await expect(page).toHaveTitle('The Long Night · Cold Open');
				await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
				// It opens in the editor on an empty script, ready to write its first scene heading.
				const script = page.getByRole('textbox', { name: 'Script' });
				await expect(script).toBeFocused();
				await expect(script.locator('[data-type]')).toHaveCount(1);
				await expect(script.locator('[data-type]')).toHaveAttribute('data-type', 'sceneHeading');
				await expect(script).toHaveText('');
			});

			await test.step('it is on my projects, as the owner', async () => {
				await settle(page);
				await page.goto('/');
				const cards = page.getByRole('listitem');
				await expect(cards.getByRole('heading', { level: 2 })).toHaveText(['The Long Night']);
				await expect(cards.nth(0)).toContainText('Feature screenplay · 0 pages');
				await expect(cards.nth(0)).toContainText('Edited just now');
				await expect(cards.nth(0).getByText(/^Shared by/)).toHaveCount(0);
				const [{ role }] = await onDatabase(
					(sql) => sql<{ role: string }[]>`
						select role from project_members join users on users.id = user_id
						where users.email = ${writer.email}`
				);
				expect(role).toBe('owner');
			});
		}
	);
});

test.describe('renaming and duplicating a project', () => {
	// A refused title comes back as "400 Bad Request", with its message.
	test.use({ expectedProblems: [/^HTTP 400: .*\?\/rename$/] });

	test(
		'I rename a project from its card or its page, and my co-writer can too',
		{ tag: '@F06' },
		async ({ page }, testInfo) => {
			const writer = reviser(testInfo.project.name);
			await clearProjects(writer.email);
			const pilot = await addProject({ title: 'Pilot', owner: writer.email, minutesAgo: 60 });
			const shared = await addProject({
				title: 'Night Shift',
				owner: PARTNER.email,
				coWriter: writer.email,
				minutesAgo: 30
			});
			const cards = page.getByRole('listitem');
			const more = (title: string) =>
				page.getByRole('button', { name: `More actions for ${title}`, exact: true });
			const dialog = page.getByRole('dialog', { name: 'Rename project' });
			const title = dialog.getByRole('textbox', { name: 'Title' });

			await test.step("each card's More menu offers Rename", async () => {
				await signIn(page, writer);
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				await expect(cards.getByRole('heading', { level: 2 })).toHaveText(['Night Shift', 'Pilot']);
				await more('Pilot').click();
				await expect(more('Pilot')).toHaveAttribute('aria-expanded', 'true');
				await expect(page.getByRole('button', { name: 'Rename' })).toBeFocused();
				expect(await axeViolations(page)).toEqual([]);
			});

			await test.step('Rename opens a dialog with the title selected, ready to type over', async () => {
				await page.getByRole('button', { name: 'Rename' }).click();
				await expect(dialog).toBeVisible();
				await expect(title).toBeFocused();
				await expect(title).toHaveValue('Pilot');
				expect(
					await title.evaluate((field: HTMLInputElement) => [
						field.selectionStart,
						field.selectionEnd
					])
				).toEqual([0, 5]);
				expect(await axeViolations(page)).toEqual([]);
			});

			await test.step('a blank title is refused, with a message beside the field', async () => {
				await title.fill('   ');
				await title.press('Enter');
				await expect(title).toHaveAccessibleDescription('Give your project a title.');
				await expect(title).toHaveAttribute('aria-invalid', 'true');
				await expect(title).toBeFocused();
				await expect(dialog).toBeVisible();
				expect(await axeViolations(page)).toEqual([]);
				expect(await savedTitle(pilot)).toBe('Pilot');
			});

			await test.step('Escape or Cancel closes it, changing nothing, and focus goes back', async () => {
				await page.keyboard.press('Escape');
				await expect(dialog).toBeHidden();
				await expect(more('Pilot')).toBeFocused();
				// Opened again, it starts fresh.
				await page.keyboard.press('Enter');
				await page.keyboard.press('Enter');
				await expect(title).toHaveValue('Pilot');
				await expect(title).not.toHaveAttribute('aria-invalid');
				await dialog.getByRole('button', { name: 'Cancel' }).click();
				await expect(dialog).toBeHidden();
				await expect(more('Pilot')).toBeFocused();
				expect(await savedTitle(pilot)).toBe('Pilot');
			});

			await test.step("a refusal that comes back after it's closed isn't shown next time", async () => {
				// Found in review, PR #52.
				const slow = await holdAction(page, 'rename');
				await page.keyboard.press('Enter');
				await page.keyboard.press('Enter');
				await title.fill('');
				const answered = slow.answered();
				await title.press('Enter');
				await page.keyboard.press('Escape');
				await expect(dialog).toBeHidden();
				slow.release();
				await answered;
				await slow.stop();
				await expect(more('Pilot')).toBeFocused();
				await page.keyboard.press('Enter');
				await page.keyboard.press('Enter');
				await expect(title).toHaveValue('Pilot');
				await expect(title).not.toHaveAttribute('aria-invalid');
				await expect(dialog.getByText('Give your project a title.')).toHaveCount(0);
				await dialog.getByRole('button', { name: 'Cancel' }).click();
				await expect(more('Pilot')).toBeFocused();
			});

			await test.step('Save renames it, and it moves to the top as just edited', async () => {
				await page.keyboard.press('Enter');
				await page.keyboard.press('Enter');
				await title.fill('  Pilot, Take Two ');
				await dialog.getByRole('button', { name: 'Save' }).click();
				await expect(dialog).toBeHidden();
				await expect(cards.getByRole('heading', { level: 2 })).toHaveText([
					'Pilot, Take Two',
					'Night Shift'
				]);
				await expect(cards.nth(0)).toContainText('Edited just now');
				await expect(more('Pilot, Take Two')).toBeFocused();
				expect(await savedTitle(pilot)).toBe('Pilot, Take Two');
			});

			await test.step('a project shared with me: I can rename it, but not duplicate it', async () => {
				await more('Night Shift').click();
				await expect(page.getByRole('button', { name: 'Duplicate' })).toHaveCount(0);
				await page.getByRole('button', { name: 'Rename' }).click();
				await title.fill('Night Shift Redux');
				await title.press('Enter');
				await expect(cards.getByRole('heading', { level: 2 })).toHaveText([
					'Night Shift Redux',
					'Pilot, Take Two'
				]);
				expect(await savedTitle(shared)).toBe('Night Shift Redux');
			});

			await test.step("from the project's page too", async () => {
				await settle(page);
				await cards.getByRole('link', { name: 'Pilot, Take Two' }).click();
				await expect(
					page.getByRole('heading', { level: 1, name: 'Pilot, Take Two' })
				).toBeVisible();
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				// Words typed just before renaming stay, and still save: renaming once rebuilt the
				// editor from the script as last saved (story 2.6).
				const script = page.getByRole('textbox', { name: 'Script' });
				await script.click();
				await page.keyboard.type('Still here.');
				await expect(script).toHaveText('Still here.');
				const menu = page.getByRole('button', { name: 'Project actions for Pilot, Take Two' });
				await menu.click();
				await page.getByRole('button', { name: 'Rename' }).click();
				await expect(title).toHaveValue('Pilot, Take Two');
				await title.fill('The Pilot');
				await title.press('Enter');
				await expect(page.getByRole('heading', { level: 1, name: 'The Pilot' })).toBeVisible();
				await expect(page).toHaveTitle('The Pilot · Cold Open');
				await expect(dialog).toBeHidden();
				await expect(script).toHaveText('Still here.');
				await expect(
					page.getByRole('button', { name: 'Project actions for The Pilot' })
				).toBeFocused();
				expect(await savedTitle(pilot)).toBe('The Pilot');
				await expect(page.getByTestId('save-status')).toHaveText('Saved');
				await page.reload();
				await expect(script).toHaveText('Still here.');
				expect(await axeViolations(page)).toEqual([]);
			});
		}
	);

	test(
		'I duplicate a project of mine, and the copy is mine alone',
		{ tag: '@F07' },
		async ({ page }, testInfo) => {
			const writer = reviser(testInfo.project.name);
			await clearProjects(writer.email);
			const pilot = await addProject({
				title: 'Pilot',
				owner: writer.email,
				coWriter: PARTNER.email,
				pageCount: 12,
				minutesAgo: 60
			});
			await addScript(pilot, ['The lights come up.', 'Nobody moves.']);
			await addProject({ title: 'The Heist', owner: writer.email, minutesAgo: 30 });
			const cards = page.getByRole('listitem');
			const more = (title: string) =>
				page.getByRole('button', { name: `More actions for ${title}`, exact: true });

			await test.step('Duplicate makes "<title> (copy)" at the top, and says so', async () => {
				await signIn(page, writer);
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				await more('Pilot').click();
				await page.getByRole('button', { name: 'Duplicate' }).click();
				await expect(page.getByRole('status')).toHaveText('Made a copy: Pilot (copy)');
				await expect(cards.getByRole('heading', { level: 2 })).toHaveText([
					'Pilot (copy)',
					'The Heist',
					'Pilot'
				]);
				await expect(cards.nth(0)).toContainText('Feature screenplay · 12 pages');
				await expect(cards.nth(0)).toContainText('Edited just now');
				await expect(page.getByRole('button', { name: 'Duplicate' })).toBeHidden();
				await expect(more('Pilot')).toBeFocused();
				expect(await axeViolations(page)).toEqual([]);
			});

			await test.step("the copy is mine, without the original's co-writer", async () => {
				const members = await onDatabase(
					(sql) => sql<{ email: string; role: string }[]>`
						select users.email, project_members.role from project_members
						join users on users.id = user_id
						join projects on projects.id = project_id
						where projects.title = 'Pilot (copy)'
							and project_id in (select project_id from project_members join users u
								on u.id = user_id where u.email = ${writer.email})`
				);
				expect(members).toEqual([{ email: writer.email, role: 'owner' }]);
			});

			await test.step('by keyboard: arrow to Duplicate, and Enter makes another', async () => {
				// The same message again is still read out: it changes, rather than staying as it was
				// (found in review, PR #52).
				await page.getByRole('status').evaluate((status) => {
					const seen: string[] = [];
					new MutationObserver(() => seen.push(status.textContent ?? '')).observe(status, {
						childList: true,
						characterData: true,
						subtree: true
					});
					(window as unknown as { announced: string[] }).announced = seen;
				});
				await page.keyboard.press('Enter');
				await page.keyboard.press('ArrowDown');
				await expect(page.getByRole('button', { name: 'Duplicate' })).toBeFocused();
				await page.keyboard.press('Enter');
				await expect(page.getByRole('status')).toHaveText('Made a copy: Pilot (copy)');
				await expect
					.poll(() => page.evaluate(() => (window as unknown as { announced: string[] }).announced))
					.toContain('Made a copy: Pilot (copy)');
				await expect(cards.getByRole('heading', { level: 2 })).toHaveText([
					'Pilot (copy)',
					'Pilot (copy)',
					'The Heist',
					'Pilot'
				]);
			});

			await test.step("on a slow connection, choosing Duplicate again while it's busy makes no extra copy", async () => {
				// Found in review, PR #52.
				const slow = await holdAction(page, 'duplicate');
				let sent = 0;
				page.on('request', (request) => {
					if (new URL(request.url()).search === '?/duplicate') sent++;
				});
				const answered = slow.answered();
				for (let i = 0; i < 2; i++) {
					await more('The Heist').click();
					await page.getByRole('button', { name: 'Duplicate' }).click();
				}
				slow.release();
				await answered;
				await slow.stop();
				await expect(page.getByRole('status')).toHaveText('Made a copy: The Heist (copy)');
				await expect(cards.getByRole('heading', { level: 2 })).toHaveText([
					'The Heist (copy)',
					'Pilot (copy)',
					'Pilot (copy)',
					'The Heist',
					'Pilot'
				]);
				expect(sent).toBe(1);
			});

			await test.step('the copy has the script, as saved (story 2.6)', async () => {
				// Clicked, as a writer would. Going straight to its address could cut off the list's
				// refresh after the last copy, which Firefox reports as an error (story 2.6).
				await page.getByRole('link', { name: 'Pilot (copy)' }).first().click();
				await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
				await expect(page.getByRole('textbox', { name: 'Script' })).toHaveText(
					'The lights come up.Nobody moves.'
				);
				await page.goBack();
				await expect(more('Pilot')).toBeVisible();
			});
		}
	);
});

test.describe("someone else's project, renamed or duplicated (threat T1)", () => {
	const post = (page: Page, action: string, form: Record<string, string>) =>
		page.request.post(`/?/${action}`, {
			form,
			headers: { origin: E2E_SETTINGS.BETTER_AUTH_URL },
			maxRedirects: 0
		});

	test('is "not found", and a co-writer can\'t duplicate', async ({ page }, testInfo) => {
		const writer = reviser(testInfo.project.name);
		await clearProjects(writer.email);
		const theirs = await addProject({ title: 'Secret Draft', owner: PARTNER.email, minutesAgo: 1 });
		const shared = await addProject({
			title: 'Night Shift',
			owner: PARTNER.email,
			coWriter: writer.email,
			minutesAgo: 1
		});
		await signIn(page, writer);
		for (const id of [theirs, randomUUID(), 'not-a-project']) {
			expect((await post(page, 'rename', { id, title: 'Mine Now' })).status(), id).toBe(404);
			expect((await post(page, 'duplicate', { id })).status(), id).toBe(404);
		}
		expect((await post(page, 'duplicate', { id: shared })).status()).toBe(403);
		expect(await savedTitle(theirs)).toBe('Secret Draft');
		await settle(page);
		await page.goto('/');
		await expect(page.getByRole('listitem').getByRole('heading', { level: 2 })).toHaveText([
			'Night Shift'
		]);
	});
});

test.describe("someone else's project (threat T1)", () => {
	test.use({ expectedProblems: [/^HTTP 404: /] });

	test('is "not found", exactly like one that doesn\'t exist', async ({ page }, testInfo) => {
		const writer = lister(testInfo.project.name);
		const theirs = await addProject({ title: 'Secret Draft', owner: PARTNER.email, minutesAgo: 1 });
		await signIn(page, writer);
		for (const id of [theirs, randomUUID(), 'not-a-project']) {
			await settle(page);
			const response = await page.goto(`/projects/${id}`);
			expect(response!.status(), id).toBe(404);
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
			await expect(page.getByText('Secret Draft')).toHaveCount(0);
		}
	});
});
