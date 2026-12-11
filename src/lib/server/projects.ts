// Project access (story 1.4; threat T1 in docs/security.md). Every read or change of a project goes
// through here, as the signed-in writer, and nothing else touches the project tables: a test
// fails if any other file does (projects.spec.ts).
//
// The rules:
// - A project has one owner and at most one co-writer.
// - Someone who isn't a member gets "not found", exactly as for a project that doesn't exist, so
//   nobody can learn which projects exist.
// - A co-writer can do everything with a project's contents. Owner-only actions (adding and
//   removing the co-writer now; duplicating, deleting and restoring later) are refused to them.
// - Membership is looked up on every call, never remembered, so removing a member ends their
//   access at their next request.
import { error } from '@sveltejs/kit';
import { and, eq, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { isAllowed } from './allow-list.ts';
import * as schema from './db/schema.ts';

const { projectMembers, projects, users } = schema;

export type Database = PostgresJsDatabase<typeof schema>;
export type Role = (typeof schema.ROLES)[number];
export type Project = typeof projects.$inferSelect;

/** A project, as the signed-in writer may see it, and their role on it. */
export interface Membership {
	project: Project;
	role: Role;
}

/** The answer for a project that doesn't exist and for one that isn't yours: always the same. */
export const NOT_FOUND = 'Not found';
export const OWNER_ONLY = "Only the project's owner can do that.";

/**
 * Adding a co-writer: `added`, or why not. `not-signed-in`: nobody on the allow-list has signed in
 * with that email yet, so the owner should ask them to sign in first. `is-owner`: that's the owner.
 * `has-co-writer`: the project already has one (perhaps added a moment ago by another request).
 */
export type AddCoWriterResult = 'added' | 'not-signed-in' | 'is-owner' | 'has-co-writer';

// Project ids are UUIDs. Anything else can't be a project, and is "not found" before it reaches
// the database (which would otherwise refuse it as an error).
const PROJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The projects the signed-in writer can reach, and what they may do with them.
 *
 * @param allowedEmails ALLOWED_EMAILS: only someone still on it can be made a co-writer.
 */
export function projectsFor(db: Database, writer: { id: string }, allowedEmails: Set<string>) {
	/**
	 * The project, if the writer is a member, with their role. Throws "not found" (404) otherwise,
	 * and "owner only" (403) when `need` is `owner` and they're the co-writer.
	 */
	async function open(projectId: string, need: Role = 'co-writer'): Promise<Membership> {
		if (!PROJECT_ID.test(projectId)) error(404, NOT_FOUND);
		const [membership] = await db
			.select({ project: projects, role: projectMembers.role })
			.from(projectMembers)
			.innerJoin(projects, eq(projects.id, projectMembers.projectId))
			.where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, writer.id)));
		if (!membership) error(404, NOT_FOUND);
		if (need === 'owner' && membership.role !== 'owner') error(403, OWNER_ONLY);
		return membership;
	}

	return {
		open,

		/** A new project, owned by the writer. */
		async create(fields: { title: string; scriptType: string }): Promise<Project> {
			return db.transaction(async (tx) => {
				const [project] = await tx.insert(projects).values(fields).returning();
				await tx
					.insert(projectMembers)
					.values({ projectId: project!.id, userId: writer.id, role: 'owner' });
				return project!;
			});
		},

		/** Owner only. Makes the writer who signs in with `email` the project's co-writer. */
		async addCoWriter(projectId: string, email: string): Promise<AddCoWriterResult> {
			await open(projectId, 'owner');
			const [coWriter] = await db
				.select()
				.from(users)
				.where(eq(sql`lower(${users.email})`, email.trim().toLowerCase()));
			if (!coWriter || !isAllowed(allowedEmails, coWriter)) return 'not-signed-in';
			if (coWriter.id === writer.id) return 'is-owner';
			// The database allows one co-writer per project. If another request added one first, even
			// a moment ago, nothing is added here.
			const added = await db
				.insert(projectMembers)
				.values({ projectId, userId: coWriter.id, role: 'co-writer' })
				.onConflictDoNothing()
				.returning();
			return added.length ? 'added' : 'has-co-writer';
		},

		/** Owner only. Ends the co-writer's access, from their next request. */
		async removeCoWriter(projectId: string): Promise<void> {
			await open(projectId, 'owner');
			await db
				.delete(projectMembers)
				.where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.role, 'co-writer')));
		}
	};
}

export type Projects = ReturnType<typeof projectsFor>;
