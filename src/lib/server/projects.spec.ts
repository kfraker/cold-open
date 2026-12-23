// Story 1.4 and threat T1: the project access rules, against a real Postgres (the unit tests'
// throwaway database, scripts/unit-test-database.ts), so the database's own constraints are tested
// too, including two requests at the same moment.
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isHttpError } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { projectMembers, projects } from './db/project-tables.ts';
import * as schema from './db/schema.ts';
import {
	NOT_FOUND,
	OWNER_ONLY,
	projectsFor,
	removeExpiredTrash,
	type Database
} from './projects.ts';

const client = postgres(inject('databaseUrl'), { max: 8, onnotice: () => {} });
const db: Database = drizzle(client, { schema });
afterAll(() => client.end());

/** A writer who has signed in, with a unique email; on the allow-list unless `allowed` is false. */
const allowedEmails = new Set<string>();
async function signedIn(name: string, { allowed = true, verified = true } = {}) {
	const email = `${name}-${randomUUID()}@example.com`;
	const [user] = await db
		.insert(schema.users)
		.values({ id: randomUUID(), name, email, emailVerified: verified })
		.returning();
	if (allowed) allowedEmails.add(email);
	return { ...user!, projects: projectsFor(db, user!, allowedEmails) };
}

/** An owner's new project, and (unless `coWriter` is false) a co-writer on it. */
async function project({ coWriter = true } = {}) {
	const owner = await signedIn('owner');
	const partner = await signedIn('partner');
	const stranger = await signedIn('stranger');
	const created = await owner.projects.create({ title: 'Night Shift', scriptType: 'feature' });
	if (coWriter) expect(await owner.projects.addCoWriter(created.id, partner.email)).toBe('added');
	return { owner, partner, stranger, id: created.id };
}

/** The HTTP status a call failed with. */
async function status(call: Promise<unknown>) {
	const failure = await call.then(
		() => undefined,
		(e: unknown) => e
	);
	if (!isHttpError(failure)) throw new Error(`expected an HTTP error, got ${String(failure)}`);
	return { status: failure.status, message: failure.body.message };
}
const notFound = { status: 404, message: NOT_FOUND };
const ownerOnly = { status: 403, message: OWNER_ONLY };

/** Sets when a project was last edited. */
const editedAt = (id: string, when: string) =>
	db
		.update(projects)
		.set({ updatedAt: new Date(when) })
		.where(eq(projects.id, id));

describe('a new project', () => {
	it('is owned by the writer who creates it, and opens for them as the owner', async () => {
		const { owner, id } = await project({ coWriter: false });
		const { project: opened, role } = await owner.projects.open(id);
		expect(role).toBe('owner');
		expect(opened).toMatchObject({ id, title: 'Night Shift', scriptType: 'feature' });
		expect((await owner.projects.open(id, 'owner')).role).toBe('owner');
	});
});

describe('someone who is not a member (threat T1)', () => {
	it("gets 'not found' for another writer's project, the same as for one that doesn't exist", async () => {
		const { stranger, id } = await project();
		expect(await status(stranger.projects.open(id))).toEqual(notFound);
		expect(await status(stranger.projects.open(randomUUID()))).toEqual(notFound);
		expect(await status(stranger.projects.open('not-a-project'))).toEqual(notFound);
	});

	it("can't add or remove a co-writer, and learns nothing from trying", async () => {
		const { stranger, id } = await project({ coWriter: false });
		expect(await status(stranger.projects.addCoWriter(id, stranger.email))).toEqual(notFound);
		expect(await status(stranger.projects.removeCoWriter(id))).toEqual(notFound);
	});

	it("can't rename or duplicate the project, and learns nothing from trying (story 1.7)", async () => {
		const { owner, stranger, id } = await project();
		expect(await status(stranger.projects.rename(id, 'Mine Now'))).toEqual(notFound);
		expect(await status(stranger.projects.duplicate(id))).toEqual(notFound);
		expect(await status(stranger.projects.rename(randomUUID(), 'Mine Now'))).toEqual(notFound);
		expect(await status(owner.projects.rename('not-a-project', 'Mine Now'))).toEqual(notFound);
		expect((await owner.projects.open(id)).project.title).toBe('Night Shift');
		expect(await stranger.projects.list()).toEqual([]);
	});
});

describe('the co-writer', () => {
	it('opens the project as the co-writer, to work on everything in it', async () => {
		const { partner, id } = await project();
		const { project: opened, role } = await partner.projects.open(id);
		expect(role).toBe('co-writer');
		expect(opened.id).toBe(id);
	});

	it('is refused the owner-only actions', async () => {
		const { partner, stranger, id } = await project();
		expect(await status(partner.projects.open(id, 'owner'))).toEqual(ownerOnly);
		expect(await status(partner.projects.addCoWriter(id, stranger.email))).toEqual(ownerOnly);
		expect(await status(partner.projects.removeCoWriter(id))).toEqual(ownerOnly);
		expect(await status(partner.projects.duplicate(id))).toEqual(ownerOnly);
		expect(await status(partner.projects.trash(id))).toEqual(ownerOnly);
		expect(await partner.projects.list()).toHaveLength(1);
	});

	it('loses access from their next request once removed, and the owner keeps theirs', async () => {
		const { owner, partner, id } = await project();
		await owner.projects.removeCoWriter(id);
		expect(await status(partner.projects.open(id))).toEqual(notFound);
		expect((await owner.projects.open(id)).role).toBe('owner');
	});
});

describe('the project list (story 1.5)', () => {
	it('is empty for a writer with no projects', async () => {
		const newcomer = await signedIn('newcomer');
		expect(await newcomer.projects.list()).toEqual([]);
	});

	it("has the writer's own projects and those shared with them, last edited first", async () => {
		const writer = await signedIn('writer');
		const { owner, partner, id: shared } = await project({ coWriter: false });
		expect(await owner.projects.addCoWriter(shared, writer.email)).toBe('added');
		const older = await writer.projects.create({ title: 'Pilot', scriptType: 'feature' });
		const newer = await writer.projects.create({ title: 'The Heist', scriptType: 'feature' });
		await editedAt(older.id, '2026-12-01T10:00:00Z');
		await editedAt(shared, '2026-12-05T10:00:00Z');
		await editedAt(newer.id, '2026-12-10T10:00:00Z');

		expect(await writer.projects.list()).toEqual([
			{
				id: newer.id,
				title: 'The Heist',
				scriptType: 'feature',
				pageCount: 0,
				updatedAt: new Date('2026-12-10T10:00:00Z'),
				sharedBy: null
			},
			expect.objectContaining({ id: shared, title: 'Night Shift', sharedBy: 'owner' }),
			expect.objectContaining({ id: older.id, title: 'Pilot', sharedBy: null })
		]);
		// The owner sees it as their own, and nobody else sees it at all.
		expect(await owner.projects.list()).toEqual([
			expect.objectContaining({ id: shared, sharedBy: null })
		]);
		expect(await partner.projects.list()).toEqual([]);
	});

	it('keeps projects edited at the same moment in a fixed order', async () => {
		const writer = await signedIn('writer');
		const ids: string[] = [];
		for (const title of ['A', 'B', 'C']) {
			const { id } = await writer.projects.create({ title, scriptType: 'feature' });
			await editedAt(id, '2026-12-10T10:00:00Z');
			ids.push(id);
		}
		expect((await writer.projects.list()).map((p) => p.id)).toEqual(ids.toSorted());
	});

	it('drops a shared project once the co-writer is removed', async () => {
		const { owner, partner, id } = await project();
		expect(await partner.projects.list()).toHaveLength(1);
		await owner.projects.removeCoWriter(id);
		expect(await partner.projects.list()).toEqual([]);
	});
});

describe('renaming a project (story 1.7)', () => {
	it('changes its title for everyone on it, and counts as an edit', async () => {
		const { owner, partner, id } = await project();
		await editedAt(id, '2026-12-01T10:00:00Z');
		await owner.projects.rename(id, 'Day Shift');
		const { project: renamed } = await partner.projects.open(id);
		expect(renamed.title).toBe('Day Shift');
		expect(renamed.updatedAt.getTime()).toBeGreaterThan(Date.parse('2026-12-01T10:00:00Z'));
	});

	it('is open to the co-writer too', async () => {
		const { owner, partner, id } = await project();
		await partner.projects.rename(id, 'Graveyard Shift');
		expect((await owner.projects.open(id)).project.title).toBe('Graveyard Shift');
	});

	it('moves the project to the top of the list', async () => {
		const writer = await signedIn('writer');
		const first = await writer.projects.create({ title: 'Pilot', scriptType: 'feature' });
		const second = await writer.projects.create({ title: 'The Heist', scriptType: 'feature' });
		await editedAt(first.id, '2026-12-01T10:00:00Z');
		await editedAt(second.id, '2026-12-02T10:00:00Z');
		await writer.projects.rename(first.id, 'Pilot, Take Two');
		expect((await writer.projects.list()).map((p) => p.title)).toEqual([
			'Pilot, Take Two',
			'The Heist'
		]);
	});
});

describe('duplicating a project (story 1.7)', () => {
	it('makes "<title> (copy)" with the same type and page count, owned by the writer', async () => {
		const { owner, id } = await project({ coWriter: false });
		await db.update(projects).set({ pageCount: 12 }).where(eq(projects.id, id));
		const copy = await owner.projects.duplicate(id);
		expect(copy.id).not.toBe(id);
		expect(copy).toMatchObject({
			title: 'Night Shift (copy)',
			scriptType: 'feature',
			pageCount: 12
		});
		expect((await owner.projects.open(copy.id, 'owner')).role).toBe('owner');
		// The original is unchanged, and the copy is newest.
		expect((await owner.projects.open(id)).project.title).toBe('Night Shift');
		expect((await owner.projects.list()).map((p) => p.id)).toEqual([copy.id, id]);
	});

	it("doesn't add the co-writer to the copy", async () => {
		const { owner, partner, id } = await project();
		const copy = await owner.projects.duplicate(id);
		expect(await status(partner.projects.open(copy.id))).toEqual(notFound);
		expect((await partner.projects.list()).map((p) => p.id)).toEqual([id]);
		const members = await db
			.select()
			.from(projectMembers)
			.where(eq(projectMembers.projectId, copy.id));
		expect(members).toEqual([expect.objectContaining({ userId: owner.id, role: 'owner' })]);
	});

	it('shortens a long title to fit "(copy)", so the copy is saved', async () => {
		const owner = await signedIn('owner');
		const long = await owner.projects.create({ title: 'A'.repeat(200), scriptType: 'feature' });
		const copy = await owner.projects.duplicate(long.id);
		expect(copy.title).toBe(`${'A'.repeat(193)} (copy)`);
	});
});

describe('adding a co-writer', () => {
	it('works for anyone on the allow-list who has signed in, whatever the email case', async () => {
		const { owner, partner, id } = await project({ coWriter: false });
		expect(await owner.projects.addCoWriter(id, ` ${partner.email.toUpperCase()} `)).toBe('added');
		expect((await partner.projects.open(id)).role).toBe('co-writer');
	});

	it("asks for someone to sign in first if they haven't, or aren't allowed to", async () => {
		const { owner, id } = await project({ coWriter: false });
		const removed = await signedIn('removed', { allowed: false });
		const unverified = await signedIn('unverified', { verified: false });
		expect(await owner.projects.addCoWriter(id, 'never-signed-in@example.com')).toBe(
			'not-signed-in'
		);
		expect(await owner.projects.addCoWriter(id, removed.email)).toBe('not-signed-in');
		expect(await owner.projects.addCoWriter(id, unverified.email)).toBe('not-signed-in');
		expect(await status(removed.projects.open(id))).toEqual(notFound);
	});

	it("can't make the owner their own co-writer", async () => {
		const { owner, id } = await project({ coWriter: false });
		expect(await owner.projects.addCoWriter(id, owner.email)).toBe('is-owner');
	});

	it('says so when the co-writer is added again', async () => {
		// Found in review (PR #46): a repeated request answered as if someone else held the place.
		const { owner, partner, id } = await project();
		expect(await owner.projects.addCoWriter(id, partner.email)).toBe('already-co-writer');
	});

	it('refuses a second co-writer', async () => {
		const { owner, stranger, id } = await project();
		expect(await owner.projects.addCoWriter(id, stranger.email)).toBe('has-co-writer');
		expect(await status(stranger.projects.open(id))).toEqual(notFound);
	});

	it('lets a different co-writer join once the first is removed', async () => {
		const { owner, partner, stranger, id } = await project();
		await owner.projects.removeCoWriter(id);
		expect(await owner.projects.addCoWriter(id, stranger.email)).toBe('added');
		expect((await stranger.projects.open(id)).role).toBe('co-writer');
		expect(await status(partner.projects.open(id))).toEqual(notFound);
	});

	it('adds only one, when two are added at the same moment', async () => {
		// Repeated, because a race that's lost only sometimes would pass a single try.
		for (let attempt = 0; attempt < 10; attempt++) {
			const { owner, partner, stranger, id } = await project({ coWriter: false });
			const results = await Promise.all([
				owner.projects.addCoWriter(id, partner.email),
				owner.projects.addCoWriter(id, stranger.email)
			]);
			expect(results.sort()).toEqual(['added', 'has-co-writer']);
			const members = await db
				.select()
				.from(projectMembers)
				.where(eq(projectMembers.projectId, id));
			expect(members.filter((m) => m.role === 'co-writer')).toHaveLength(1);
		}
	});
});

/** Sets when a project was deleted, as so many days ago. */
const deletedDaysAgo = (id: string, days: number) =>
	client`update projects set deleted_at = now() - make_interval(days => ${days}) where id = ${id}`;

describe('deleting a project (story 1.8)', () => {
	it("hides it from everyone, its co-writer too, and puts it in the owner's Recently deleted", async () => {
		const { owner, partner, id } = await project();
		expect(await owner.projects.trashed()).toEqual([]);
		expect((await owner.projects.trash(id)).title).toBe('Night Shift');
		for (const writer of [owner, partner]) {
			expect(await status(writer.projects.open(id))).toEqual(notFound);
			expect(await writer.projects.list()).toEqual([]);
		}
		const [trashed, ...more] = await owner.projects.trashed();
		expect(more).toEqual([]);
		expect(trashed).toMatchObject({ id, title: 'Night Shift', scriptType: 'feature' });
		expect(Date.now() - trashed!.deletedAt.getTime()).toBeLessThan(60_000);
		// Only the owner's Recently deleted has it.
		expect(await partner.projects.trashed()).toEqual([]);
	});

	it('is for the owner only, and anyone else learns nothing from trying', async () => {
		const { partner, stranger, id } = await project();
		expect(await status(partner.projects.trash(id))).toEqual(ownerOnly);
		for (const missing of [id, randomUUID(), 'not-a-project'])
			expect(await status(stranger.projects.trash(missing))).toEqual(notFound);
		expect((await partner.projects.open(id)).role).toBe('co-writer');
	});

	it('leaves nothing else to do with it: it\'s "not found" until restored', async () => {
		const { owner, stranger, id } = await project({ coWriter: false });
		await owner.projects.trash(id);
		expect(await status(owner.projects.trash(id))).toEqual(notFound);
		expect(await status(owner.projects.rename(id, 'Renamed'))).toEqual(notFound);
		expect(await status(owner.projects.duplicate(id))).toEqual(notFound);
		expect(await status(owner.projects.addCoWriter(id, stranger.email))).toEqual(notFound);
		expect(await status(owner.projects.removeCoWriter(id))).toEqual(notFound);
	});

	it('lists the last deleted first', async () => {
		const owner = await signedIn('owner');
		const first = await owner.projects.create({ title: 'First', scriptType: 'feature' });
		const second = await owner.projects.create({ title: 'Second', scriptType: 'feature' });
		await owner.projects.trash(second.id);
		await owner.projects.trash(first.id);
		await deletedDaysAgo(second.id, 3);
		expect((await owner.projects.trashed()).map(({ title }) => title)).toEqual(['First', 'Second']);
	});
});

describe('restoring a project (story 1.8)', () => {
	it('brings it back as it was, for its co-writer too, in the same place on the list', async () => {
		const { owner, partner, id } = await project();
		const other = await owner.projects.create({ title: 'Other', scriptType: 'feature' });
		await editedAt(id, '2026-12-01T00:00:00Z');
		await editedAt(other.id, '2026-12-02T00:00:00Z');
		await owner.projects.trash(id);
		await deletedDaysAgo(id, 29);
		expect(await owner.projects.restore(id)).toEqual({ id, title: 'Night Shift' });
		expect(await owner.projects.trashed()).toEqual([]);
		expect((await owner.projects.list()).map(({ title }) => title)).toEqual([
			'Other',
			'Night Shift'
		]);
		expect((await partner.projects.open(id)).role).toBe('co-writer');
		expect((await partner.projects.list()).map(({ id }) => id)).toEqual([id]);
	});

	it('is for the owner only: the co-writer and anyone else get "not found"', async () => {
		const { owner, partner, stranger, id } = await project();
		await owner.projects.trash(id);
		for (const writer of [partner, stranger])
			expect(await status(writer.projects.restore(id))).toEqual(notFound);
		expect(await owner.projects.trashed()).toHaveLength(1);
	});

	it('is "not found" for a project that isn\'t deleted, or doesn\'t exist', async () => {
		const { owner, id } = await project({ coWriter: false });
		for (const missing of [id, randomUUID(), 'not-a-project'])
			expect(await status(owner.projects.restore(missing))).toEqual(notFound);
	});

	it("can't happen once 30 days have passed, even before the cleanup has run", async () => {
		const { owner, id } = await project({ coWriter: false });
		await owner.projects.trash(id);
		await deletedDaysAgo(id, 30);
		expect(await owner.projects.trashed()).toEqual([]);
		expect(await status(owner.projects.restore(id))).toEqual(notFound);
		expect(await status(owner.projects.open(id))).toEqual(notFound);
	});
});

describe('the daily cleanup (story 1.8)', () => {
	it('removes for good only the projects deleted 30 or more days ago, with their members', async () => {
		// Earlier tests may have left some past their 30 days.
		await removeExpiredTrash(db);
		const expired = await project();
		const older = await project({ coWriter: false });
		const recent = await project({ coWriter: false });
		const kept = await project({ coWriter: false });
		for (const [{ owner, id }, days] of [
			[expired, 30],
			[older, 90],
			[recent, 29]
		] as const) {
			await owner.projects.trash(id);
			await deletedDaysAgo(id, days);
		}
		expect(await removeExpiredTrash(db)).toBe(2);
		for (const { id } of [expired, older]) {
			expect(await client`select 1 from projects where id = ${id}`).toHaveLength(0);
			expect(await client`select 1 from project_members where project_id = ${id}`).toHaveLength(0);
		}
		expect(await recent.owner.projects.trashed()).toHaveLength(1);
		expect((await kept.owner.projects.open(kept.id)).role).toBe('owner');
		expect(await removeExpiredTrash(db)).toBe(0);
	});
});

describe('the database itself', () => {
	const add = (projectId: string, userId: string, role: string) =>
		client`insert into project_members (project_id, user_id, role) values (${projectId}, ${userId}, ${role})`;

	it('refuses a second co-writer or a second owner, whatever adds them', async () => {
		const { stranger, id } = await project();
		await expect(add(id, stranger.id, 'co-writer')).rejects.toMatchObject({
			constraint_name: 'project_members_one_co_writer_idx'
		});
		await expect(add(id, stranger.id, 'owner')).rejects.toMatchObject({
			constraint_name: 'project_members_one_owner_idx'
		});
	});

	it('refuses a role that is neither owner nor co-writer', async () => {
		const { stranger, id } = await project({ coWriter: false });
		await expect(add(id, stranger.id, 'editor')).rejects.toMatchObject({
			constraint_name: 'project_members_role_check'
		});
	});

	it('refuses a negative page count', async () => {
		// Found in review (PR #47).
		const { id } = await project({ coWriter: false });
		await expect(
			db.update(projects).set({ pageCount: -1 }).where(eq(projects.id, id))
		).rejects.toMatchObject({ cause: { constraint_name: 'projects_page_count_check' } });
		await db.update(projects).set({ pageCount: 0 }).where(eq(projects.id, id));
	});

	it('refuses a blank title, or one over 200 characters, and creates nothing then', async () => {
		// Story 1.6: the New project form refuses these first (src/lib/new-project.ts).
		const writer = await signedIn('writer');
		for (const title of ['', '   ', 'A'.repeat(201)])
			await expect(writer.projects.create({ title, scriptType: 'feature' })).rejects.toMatchObject({
				cause: { constraint_name: 'projects_title_check' }
			});
		expect(await writer.projects.list()).toEqual([]);
		const longest = await writer.projects.create({ title: 'A'.repeat(200), scriptType: 'feature' });
		expect(longest.title).toHaveLength(200);
	});

	it("won't delete a writer who is on a project, so no project loses its owner", async () => {
		// Found in review (PR #46): deleting an owner's account left their project with no owner.
		const { owner, partner, id } = await project();
		for (const writer of [owner, partner])
			await expect(
				db.delete(schema.users).where(eq(schema.users.id, writer.id))
			).rejects.toMatchObject({
				cause: { constraint_name: 'project_members_user_id_users_id_fk' }
			});
		await owner.projects.removeCoWriter(id);
		await db.delete(schema.users).where(eq(schema.users.id, partner.id));
		expect(await client`select 1 from users where id = ${partner.id}`).toHaveLength(0);
	});

	it('removes memberships along with their project', async () => {
		const { id } = await project();
		await db.delete(projects).where(eq(projects.id, id));
		expect(await client`select 1 from project_members where project_id = ${id}`).toHaveLength(0);
	});
});

// "Every project query goes through one module" (story 1.4): only the access module may import the
// project tables, and no other server code may name them in SQL. Found in review (PR #46): an
// earlier version matched names, which missed `const { projects } = tables` and flagged ordinary
// words in comments.
describe('the project tables', () => {
	const IMPORTS_TABLES = /project-tables/;
	const SQL = [
		/\b(?:project_members|script_changes)\b/,
		/\b(?:from|into|update|join|table)\s+"?(?:projects|scripts)\b/i
	];
	const withoutComments = (code: string) =>
		code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
	const reachesDirectly = (code: string) => {
		const live = withoutComments(code);
		return IMPORTS_TABLES.test(live) || SQL.some((pattern) => pattern.test(live));
	};
	// The access module, the tables themselves, and the tests of both. (The schema's test only
	// inspects the table definitions.)
	const ALLOWED = [
		'src/lib/server/projects.ts',
		'src/lib/server/projects.spec.ts',
		'src/lib/server/project-scripts.spec.ts',
		'src/lib/server/db/project-tables.ts',
		'src/lib/server/db/schema.spec.ts'
	];

	function sourceFiles(dir: string): string[] {
		return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) return sourceFiles(path);
			return /\.(?:ts|js|svelte)$/.test(entry.name)
				? [relative('.', path).replace(/\\/g, '/')]
				: [];
		});
	}

	it('are spotted however code reaches them directly', () => {
		for (const code of [
			"import { projects } from './db/project-tables.ts';",
			"import * as tables from '#lib/server/db/project-tables.ts'; const { projects: p } = tables;",
			"const { projectMembers } = await import('./db/project-tables');",
			'sql`select * from projects`',
			'sql`update "projects" set title = ${title}`',
			"client.unsafe('delete from project_members')",
			'sql`insert into scripts values (${id})`',
			'sql`select * from script_changes`'
		])
			expect(reachesDirectly(code), code).toBe(true);
		for (const code of [
			"import * as schema from './db/schema.ts';",
			'const projects = await list();',
			'// remove the deleted one from projects shown',
			'/* Import from projects folder */',
			"const url = 'https://example.com/a'; // from projects"
		])
			expect(reachesDirectly(code), code).toBe(false);
	});

	it('are read and changed only through the access module', () => {
		const files = sourceFiles('src');
		expect(files).toContain('src/hooks.server.ts');
		const direct = files.filter(
			(file) => !ALLOWED.includes(file) && reachesDirectly(readFileSync(file, 'utf-8'))
		);
		expect(direct).toEqual([]);
	});
});
