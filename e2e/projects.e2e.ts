// Story 1.5: the project list, and story 1.6: creating a project. Each browser has its own writers
// (settings.ts), whose projects are cleared first. The list's are set up straight in the tests'
// throwaway database, so their edit times can be chosen. Threat T1: someone else's project is "not
// found", like one that doesn't exist.
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import postgres from 'postgres';
import { axeViolations, expect, test } from './fixtures';
import { signIn } from './google';
import { creator, E2E_SETTINGS, lister, PARTNER } from './settings';

/** Runs statements on the tests' throwaway database. */
async function onDatabase<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
	const sql = postgres(E2E_SETTINGS.DATABASE_URL, { max: 1, onnotice: () => {} });
	try {
		return await run(sql);
	} finally {
		await sql.end();
	}
}

/** Deletes every project the writer is on, theirs or shared with them. */
const clearProjects = (email: string) =>
	onDatabase(
		(sql) => sql`delete from projects where id in (
			select project_id from project_members join users on users.id = user_id
			where users.email = ${email})`
	);

/**
 * A project owned by `owner`, last edited `minutesAgo`, shared with `coWriter` if given. Returns its
 * id. Times are chosen so the wording doesn't depend on the time of day: "30 minutes ago" can't be
 * yesterday, and 72 hours ago is 3 days ago in a time zone without daylight saving (below).
 */
function addProject(project: {
	title: string;
	owner: string;
	coWriter?: string;
	pageCount?: number;
	minutesAgo: number;
}): Promise<string> {
	return onDatabase(async (sql) => {
		const [{ id }] = await sql<{ id: string }[]>`
			insert into projects (title, script_type, page_count, updated_at)
			values (${project.title}, 'feature', ${project.pageCount ?? 0},
				now() - make_interval(mins => ${project.minutesAgo}))
			returning id`;
		const members = [{ email: project.owner, role: 'owner' }];
		if (project.coWriter) members.push({ email: project.coWriter, role: 'co-writer' });
		for (const { email, role } of members)
			await sql`insert into project_members (project_id, user_id, role)
				select ${id}, id, ${role} from users where email = ${email}`;
		return id;
	});
}

// Tokyo has no daylight saving, so 72 hours is always 3 calendar days (found in review, PR #47),
// and it isn't UTC, so the dates are seen moving to the browser's time zone.
test.use({ timezoneId: 'Asia/Tokyo' });

/** Waits for a page to finish loading before leaving it (WebKit, story 0.5). */
const settle = (page: Page) => page.waitForLoadState('networkidle');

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
				await expect(page.getByText('Feature screenplay.', { exact: true })).toBeVisible();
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
