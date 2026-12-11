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
import * as schema from './db/schema.ts';
import { NOT_FOUND, OWNER_ONLY, projectsFor, type Database } from './projects.ts';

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
	});

	it('loses access from their next request once removed, and the owner keeps theirs', async () => {
		const { owner, partner, id } = await project();
		await owner.projects.removeCoWriter(id);
		expect(await status(partner.projects.open(id))).toEqual(notFound);
		expect((await owner.projects.open(id)).role).toBe('owner');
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
				.from(schema.projectMembers)
				.where(eq(schema.projectMembers.projectId, id));
			expect(members.filter((m) => m.role === 'co-writer')).toHaveLength(1);
		}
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

	it("removes memberships along with a project or a writer's account", async () => {
		const { partner, id } = await project();
		await db.delete(schema.users).where(eq(schema.users.id, partner.id));
		expect(await client`select 1 from project_members where user_id = ${partner.id}`).toHaveLength(
			0
		);
		await db.delete(schema.projects).where(eq(schema.projects.id, id));
		expect(await client`select 1 from project_members where project_id = ${id}`).toHaveLength(0);
	});
});

// "Every project query goes through one module" (story 1.4): nothing else in the app may name the
// project tables, by Drizzle or in SQL.
describe('the project tables', () => {
	const DIRECT = [
		/\bprojectMembers\b/,
		/\bproject_members\b/,
		/\b(?:schema|query)\.projects\b/,
		/import\s*\{[^}]*\bprojects\b[^}]*\}\s*from\s*['"][^'"]*db\/schema/,
		/\b(?:from|into|update|join|table)\s+"?projects\b"?/i
	];
	const reachesDirectly = (code: string) => DIRECT.some((pattern) => pattern.test(code));
	// The access module, the schema that defines the tables, and the tests of both. (The schema's
	// test only inspects the table definitions.)
	const ALLOWED = [
		'src/lib/server/projects.ts',
		'src/lib/server/projects.spec.ts',
		'src/lib/server/db/schema.ts',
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
			'db.select().from(projectMembers)',
			'db.query.projects.findMany()',
			'tx.insert(schema.projects)',
			"import { projects, users } from '#lib/server/db/schema.ts';",
			'sql`select * from projects`',
			'sql`update "projects" set title = ${title}`',
			'sql`delete from project_members`'
		])
			expect(reachesDirectly(code), code).toBe(true);
		for (const code of [
			"import { users } from './db/schema.ts';",
			'const projects = await list();'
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
