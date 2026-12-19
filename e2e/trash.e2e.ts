// Story 1.8: deleting a project, undoing that, and restoring it from Recently deleted, where it
// waits for 30 days. While it's deleted nobody can open it, its co-writer included, and its address
// is "not found". Each browser has its own writer (settings.ts), whose projects are cleared first.
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { axeViolations, expect, test } from './fixtures';
import { signIn } from './google';
import { addProject, clearProjects, holdAction, onDatabase, settle } from './project-helpers';
import { E2E_SETTINGS, PARTNER, remover } from './settings';

/** Whether a project is deleted, as saved. */
const isDeleted = (id: string) =>
	onDatabase(async (sql) => {
		const [row] = await sql<{ deleted: boolean }[]>`
			select deleted_at is not null as deleted from projects where id = ${id}`;
		return row!.deleted;
	});

test(
	'I delete a project, undo it, and restore one from Recently deleted',
	{ tag: '@F08' },
	async ({ page }, testInfo) => {
		// A long journey of eleven steps: delete, undo, delete from the project's page, restore, and
		// the expired cases. Under the full suite's load, WebKit took all of the usual 30 seconds, every
		// step still moving (trace, spike 2.S write-up run); alone it passes in 6-10 seconds. So it gets
		// more time.
		test.slow();
		const writer = remover(testInfo.project.name);
		await clearProjects(writer.email);
		const pilot = await addProject({
			title: 'Pilot',
			owner: writer.email,
			coWriter: PARTNER.email,
			minutesAgo: 60
		});
		const heist = await addProject({ title: 'The Heist', owner: writer.email, minutesAgo: 30 });
		await addProject({
			title: 'Night Shift',
			owner: PARTNER.email,
			coWriter: writer.email,
			minutesAgo: 10
		});
		const cards = page.getByRole('listitem');
		const titles = () => cards.getByRole('heading', { level: 2 });
		const more = (title: string) =>
			page.getByRole('button', { name: `More actions for ${title}`, exact: true });
		const confirm = (title: string) => page.getByRole('dialog', { name: `Delete “${title}”?` });
		const status = page.getByRole('status');
		const undo = page.getByRole('button', { name: 'Undo' });
		const trashLink = page.getByRole('link', { name: /^Recently deleted/ });

		await test.step('only my own projects offer Delete, at the end of the More menu', async () => {
			await signIn(page, writer);
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			await expect(titles()).toHaveText(['Night Shift', 'The Heist', 'Pilot']);
			await expect(trashLink).toHaveCount(0);
			await more('Night Shift').click();
			await expect(page.getByRole('button', { name: 'Rename' })).toBeFocused();
			await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);
			await page.keyboard.press('Escape');
			await more('Pilot').click();
			await page.keyboard.press('ArrowUp');
			await expect(page.getByRole('button', { name: 'Delete' })).toBeFocused();
			expect(await axeViolations(page)).toEqual([]);
		});

		await test.step('Delete asks first, with Cancel ready; Escape or Cancel deletes nothing', async () => {
			await page.keyboard.press('Enter');
			await expect(confirm('Pilot')).toBeVisible();
			await expect(confirm('Pilot')).toContainText(
				'It moves to Recently deleted, where you can restore it for 30 days. Until then, no one can open it.'
			);
			await expect(confirm('Pilot').getByRole('button', { name: 'Cancel' })).toBeFocused();
			expect(await axeViolations(page)).toEqual([]);
			await page.keyboard.press('Escape');
			await expect(confirm('Pilot')).toBeHidden();
			await expect(more('Pilot')).toBeFocused();
			await more('Pilot').click();
			await page.getByRole('button', { name: 'Delete' }).click();
			await confirm('Pilot').getByRole('button', { name: 'Cancel' }).click();
			await expect(confirm('Pilot')).toBeHidden();
			await expect(more('Pilot')).toBeFocused();
			expect(await isDeleted(pilot)).toBe(false);
		});

		await test.step('confirmed, it leaves the list, and a message offers Undo', async () => {
			await more('Pilot').click();
			await page.getByRole('button', { name: 'Delete' }).click();
			await confirm('Pilot').getByRole('button', { name: 'Delete' }).click();
			await expect(confirm('Pilot')).toBeHidden();
			await expect(status).toHaveText('Deleted: Pilot');
			await expect(titles()).toHaveText(['Night Shift', 'The Heist']);
			await expect(undo).toBeFocused();
			await expect(trashLink).toHaveText('Recently deleted (1)');
			expect(await isDeleted(pilot)).toBe(true);
			expect(await axeViolations(page)).toEqual([]);
		});

		await test.step('Undo puts it back in its place, with focus on it', async () => {
			await page.keyboard.press('Enter');
			await expect(status).toHaveText('Restored: Pilot');
			await expect(titles()).toHaveText(['Night Shift', 'The Heist', 'Pilot']);
			await expect(undo).toHaveCount(0);
			await expect(cards.getByRole('link', { name: 'Pilot' })).toBeFocused();
			await expect(trashLink).toHaveCount(0);
			expect(await isDeleted(pilot)).toBe(false);
		});

		await test.step("from the project's page too, which goes back to the list", async () => {
			await settle(page);
			await cards.getByRole('link', { name: 'The Heist' }).click();
			await expect(page.getByRole('heading', { level: 1, name: 'The Heist' })).toBeVisible();
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			// Delete is at the end of the project's menu, beside its title.
			const menu = page.getByRole('button', { name: 'Project actions for The Heist' });
			const remove = page.getByRole('button', { name: 'Delete' });
			await menu.click();
			await remove.click();
			await confirm('The Heist').getByRole('button', { name: 'Cancel' }).click();
			await expect(menu).toBeFocused();
			await menu.click();
			await remove.click();
			expect(await axeViolations(page)).toEqual([]);
			await confirm('The Heist').getByRole('button', { name: 'Delete' }).click();
			await expect(page.getByRole('heading', { level: 1, name: 'Your projects' })).toBeVisible();
			await expect(status).toHaveText('Deleted: The Heist');
			await expect(undo).toBeVisible();
			await expect(titles()).toHaveText(['Night Shift', 'Pilot']);
			// The address it came back to isn't kept, so reloading doesn't say it again.
			await expect(page).toHaveURL(/\/$/);
			expect(await isDeleted(heist)).toBe(true);
		});

		// One deleted 29 days ago has a day left; one deleted 31 days ago is gone.
		await addProject({
			title: 'Old Draft',
			owner: writer.email,
			minutesAgo: 0,
			deletedDaysAgo: 29
		});
		await addProject({
			title: 'Long Gone',
			owner: writer.email,
			minutesAgo: 0,
			deletedDaysAgo: 31
		});
		const rows = page.getByRole('listitem');

		await test.step('Recently deleted lists them, last deleted first, with the days left', async () => {
			await settle(page);
			await page.reload();
			await expect(status).toHaveText('');
			await expect(trashLink).toHaveText('Recently deleted (2)');
			await trashLink.click();
			await expect(page).toHaveTitle('Recently deleted · Cold Open');
			await expect(page.getByRole('heading', { level: 1, name: 'Recently deleted' })).toBeVisible();
			await expect(rows.getByRole('heading', { level: 2 })).toHaveText(['The Heist', 'Old Draft']);
			await expect(rows.nth(0)).toContainText('Feature screenplay · 30 days left');
			await expect(rows.nth(1)).toContainText('Feature screenplay · 1 day left');
			expect(await axeViolations(page)).toEqual([]);
		});

		await test.step('Restore brings one back to my projects', async () => {
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			await page.getByRole('button', { name: 'Restore The Heist' }).click();
			await expect(status).toHaveText('Restored: The Heist');
			await expect(rows.getByRole('heading', { level: 2 })).toHaveText(['Old Draft']);
			await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
			expect(await isDeleted(heist)).toBe(false);
			await settle(page);
			await page.goto('/');
			await expect(titles()).toHaveText(['Night Shift', 'The Heist', 'Pilot']);
			await expect(trashLink).toHaveText('Recently deleted (1)');
		});

		await test.step('with nothing left, Recently deleted says so', async () => {
			await onDatabase(
				(sql) => sql`update projects set deleted_at = null where title = 'Old Draft'
				and id in (select project_id from project_members join users on users.id = user_id
					where users.email = ${writer.email})`
			);
			await settle(page);
			await page.goto('/recently-deleted');
			await expect(
				page.getByText('Nothing here. Projects you delete wait here for 30 days.')
			).toBeVisible();
			expect(await axeViolations(page)).toEqual([]);
		});
	}
);

/** Moves a project's deleting back 31 days, past restoring, as if the page had stayed open. */
const expire = (id: string) =>
	onDatabase(
		(sql) => sql`update projects set deleted_at = now() - interval '31 days' where id = ${id}`
	);

test.describe('a slow connection, or a page left open', () => {
	// A restore that's too late is answered "not found" (404), which the page then explains.
	test.use({ expectedProblems: [/^HTTP 404: .*\?\/restore$/] });

	test('says what happened, without an error page', async ({ page }, testInfo) => {
		const writer = remover(testInfo.project.name);
		await clearProjects(writer.email);
		const pilot = await addProject({ title: 'Pilot', owner: writer.email, minutesAgo: 60 });
		const heist = await addProject({ title: 'The Heist', owner: writer.email, minutesAgo: 30 });
		const titles = () => page.getByRole('listitem').getByRole('heading', { level: 2 });
		const confirm = page.getByRole('dialog', { name: 'Delete “Pilot”?' });
		const status = page.getByRole('status');
		await signIn(page, writer);
		await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);

		await test.step('once Delete is pressed, the dialog waits for the answer (review, PR #53)', async () => {
			await page.getByRole('button', { name: 'More actions for Pilot', exact: true }).click();
			await page.getByRole('button', { name: 'Delete' }).click();
			const slow = await holdAction(page, 'delete');
			const answered = slow.answered();
			await confirm.getByRole('button', { name: 'Delete' }).click();
			await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeDisabled();
			await page.keyboard.press('Escape');
			await expect(confirm).toBeVisible();
			slow.release();
			await answered;
			await slow.stop();
			await expect(confirm).toBeHidden();
			await expect(status).toHaveText('Deleted: Pilot');
			await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
		});

		await test.step("Undo, once its 30 days have run out, says it couldn't (review, PR #53)", async () => {
			await expire(pilot);
			await page.getByRole('button', { name: 'Undo' }).click();
			await expect(status).toHaveText(
				"Couldn't restore Pilot. It may be back already, or its 30 days have run out."
			);
			await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
			await expect(titles()).toHaveText(['The Heist']);
		});

		await test.step('so does Restore in Recently deleted (review, PR #53)', async () => {
			await onDatabase((sql) => sql`update projects set deleted_at = now() where id = ${heist}`);
			await settle(page);
			await page.goto('/recently-deleted');
			await expect(page.getByTestId('app-shell')).toHaveClass(/\bready\b/);
			await expire(heist);
			await page.getByRole('button', { name: 'Restore The Heist' }).click();
			await expect(status).toHaveText(
				"Couldn't restore The Heist. It may be back already, or its 30 days have run out."
			);
			await expect(page.getByRole('heading', { level: 1, name: 'Recently deleted' })).toBeFocused();
			await expect(page.getByRole('listitem')).toHaveCount(0);
			expect(await axeViolations(page)).toEqual([]);
		});
	});
});

test.describe('a deleted project (threat T1)', () => {
	test.use({ expectedProblems: [/^HTTP 404: /] });

	const post = (page: Page, path: string, form: Record<string, string>) =>
		page.request.post(path, {
			form,
			headers: { origin: E2E_SETTINGS.BETTER_AUTH_URL },
			maxRedirects: 0
		});

	test('is "not found" to its co-writer and its owner, and only the owner can delete or restore', async ({
		page
	}, testInfo) => {
		const writer = remover(testInfo.project.name);
		await clearProjects(writer.email);
		const mine = await addProject({
			title: 'My Draft',
			owner: writer.email,
			minutesAgo: 1,
			deletedDaysAgo: 1
		});
		const theirs = await addProject({
			title: 'Their Draft',
			owner: PARTNER.email,
			coWriter: writer.email,
			minutesAgo: 1,
			deletedDaysAgo: 1
		});
		const shared = await addProject({
			title: 'Shared Draft',
			owner: PARTNER.email,
			coWriter: writer.email,
			minutesAgo: 1
		});
		await signIn(page, writer);
		await expect(page.getByRole('listitem').getByRole('heading', { level: 2 })).toHaveText([
			'Shared Draft'
		]);

		for (const id of [mine, theirs]) {
			await settle(page);
			const response = await page.goto(`/projects/${id}`);
			expect(response!.status(), id).toBe(404);
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
			await expect(page.getByText(/Draft/)).toHaveCount(0);
		}

		// The co-writer can't delete the project, nor find or restore it once it's deleted.
		expect((await post(page, '/?/delete', { id: shared })).status()).toBe(403);
		expect((await post(page, `/projects/${shared}?/delete`, {})).status()).toBe(403);
		for (const id of [theirs, randomUUID(), 'not-a-project']) {
			expect((await post(page, '/?/restore', { id })).status(), id).toBe(404);
			expect((await post(page, '/recently-deleted?/restore', { id })).status(), id).toBe(404);
		}
		expect(await isDeleted(shared)).toBe(false);
		expect(await isDeleted(theirs)).toBe(true);
		await settle(page);
		await page.goto('/recently-deleted');
		await expect(page.getByRole('listitem').getByRole('heading', { level: 2 })).toHaveText([
			'My Draft'
		]);
	});
});
