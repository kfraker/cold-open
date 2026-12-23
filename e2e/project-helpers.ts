// Helpers for the browser tests of projects (stories 1.5 to 1.8): setting projects up straight in
// the tests' throwaway database, so their edit and delete times can be chosen, and imitating a
// slow connection.
import type { Page } from '@playwright/test';
import postgres from 'postgres';
import { E2E_SETTINGS } from './settings';

/** Runs statements on the tests' throwaway database. */
export async function onDatabase<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
	const sql = postgres(E2E_SETTINGS.DATABASE_URL, { max: 1, onnotice: () => {} });
	try {
		return await run(sql);
	} finally {
		await sql.end();
	}
}

/** Deletes every project the writer is on, theirs or shared with them. */
export const clearProjects = (email: string) =>
	onDatabase(
		(sql) => sql`delete from projects where id in (
			select project_id from project_members join users on users.id = user_id
			where users.email = ${email})`
	);

/**
 * A project owned by `owner`, last edited `minutesAgo`, shared with `coWriter` if given, and deleted
 * `deletedDaysAgo` if given (story 1.8). Returns its id. Times are chosen so the wording doesn't
 * depend on the time of day: "30 minutes ago" can't be yesterday, and 72 hours ago is 3 days ago in
 * a time zone without daylight saving (projects.e2e.ts).
 */
export function addProject(project: {
	title: string;
	owner: string;
	coWriter?: string;
	pageCount?: number;
	minutesAgo: number;
	deletedDaysAgo?: number;
}): Promise<string> {
	return onDatabase(async (sql) => {
		const [{ id }] = await sql<{ id: string }[]>`
			insert into projects (title, script_type, page_count, updated_at, deleted_at)
			values (${project.title}, 'feature', ${project.pageCount ?? 0},
				now() - make_interval(mins => ${project.minutesAgo}),
				now() - make_interval(days => ${project.deletedDaysAgo ?? null}))
			returning id`;
		const members = [{ email: project.owner, role: 'owner' }];
		if (project.coWriter) members.push({ email: project.coWriter, role: 'co-writer' });
		for (const { email, role } of members)
			await sql`insert into project_members (project_id, user_id, role)
				select ${id}, id, ${role} from users where email = ${email}`;
		return id;
	});
}

/** Gives a project a saved script (story 2.6): these lines of action, as its saved copy. */
export const addScript = (id: string, lines: string[]) =>
	onDatabase(async (sql) => {
		const doc = {
			type: 'doc',
			content: lines.map((text) => ({
				type: 'element',
				attrs: { type: 'action', extension: null },
				content: [{ type: 'text', text }]
			}))
		};
		await sql`insert into scripts (project_id, doc, authors, saved_version, version)
			values (${id}, ${sql.json(doc)}, ${sql.json([])}, 0, 0)`;
	});

/** Waits for a page to finish loading before leaving it (WebKit, story 0.5). */
export const settle = (page: Page) => page.waitForLoadState('networkidle');

/** Holds a form's requests to one action until released, as a slow connection would. */
export async function holdAction(page: Page, action: string) {
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	const matches = (url: URL) => url.search === `?/${action}`;
	await page.route(matches, async (route) => {
		await held;
		await route.continue();
	});
	return {
		release,
		answered: () => page.waitForResponse((response) => matches(new URL(response.url()))),
		stop: () => page.unroute(matches)
	};
}

/** A project's title, as saved. */
export const savedTitle = (id: string) =>
	onDatabase(async (sql) => {
		const [row] = await sql<{ title: string }[]>`select title from projects where id = ${id}`;
		return row?.title;
	});

/** How many changes the server has saved to a project's script (story 2.6), 0 for none. */
export const savedVersion = (id: string) =>
	onDatabase(async (sql) => {
		const [row] = await sql<
			{ version: number }[]
		>`select version from scripts where project_id = ${id}`;
		return row?.version ?? 0;
	});
