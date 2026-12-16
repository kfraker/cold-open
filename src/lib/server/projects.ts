// Project access (story 1.4; threat T1 in docs/security.md). Every read or change of a project goes
// through here, as the signed-in writer. Only this file imports the project tables
// (db/project-tables.ts), and a test fails if any other file does or names them in SQL
// (projects.spec.ts).
//
// The rules:
// - A project has one owner and at most one co-writer.
// - Someone who isn't a member gets "not found", exactly as for a project that doesn't exist, so
//   nobody can learn which projects exist.
// - A co-writer can do everything with a project's contents, including renaming it. Owner-only
//   actions (adding and removing the co-writer and duplicating now; deleting and restoring later)
//   are refused to them.
// - Membership is looked up on every call, never remembered, so removing a member ends their
//   access at their next request.
import { error } from '@sveltejs/kit';
import { and, desc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { copyTitle } from '../project-title.ts';
import { isAllowed } from './allow-list.ts';
import { projectMembers, projects, ROLES } from './db/project-tables.ts';
import * as schema from './db/schema.ts';

const { users } = schema;

export type Database = PostgresJsDatabase<typeof schema>;
export type Role = (typeof ROLES)[number];
export type Project = typeof projects.$inferSelect;

/** A project, as the signed-in writer may see it, and their role on it. */
export interface Membership {
	project: Project;
	role: Role;
}

/** A project as the project list shows it (story 1.5). */
export interface ProjectSummary {
	id: string;
	title: string;
	scriptType: string;
	pageCount: number;
	/** When it was last edited. */
	updatedAt: Date;
	/** The owner's name, when the project is shared with the writer; null when it's their own. */
	sharedBy: string | null;
}

/** The answer for a project that doesn't exist and for one that isn't yours: always the same. */
export const NOT_FOUND = 'Not found';
export const OWNER_ONLY = "Only the project's owner can do that.";

/**
 * Adding a co-writer: `added`, or why not. `not-signed-in`: nobody on the allow-list has signed in
 * with that email yet, so the owner should ask them to sign in first. `is-owner`: that's the owner.
 * `already-co-writer`: they already are (perhaps a repeated request). `has-co-writer`: the project
 * already has someone else (perhaps added a moment ago by another request).
 */
export type AddCoWriterResult =
	'added' | 'not-signed-in' | 'is-owner' | 'already-co-writer' | 'has-co-writer';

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

	/** A new project, and the writer as its owner, together or not at all. */
	function createOwned(fields: typeof projects.$inferInsert): Promise<Project> {
		return db.transaction(async (tx) => {
			const [project] = await tx.insert(projects).values(fields).returning();
			await tx
				.insert(projectMembers)
				.values({ projectId: project!.id, userId: writer.id, role: 'owner' });
			return project!;
		});
	}

	return {
		open,

		/** Every project the writer is a member of, last edited first. */
		async list(): Promise<ProjectSummary[]> {
			const owners = alias(projectMembers, 'owners');
			const rows = await db
				.select({
					id: projects.id,
					title: projects.title,
					scriptType: projects.scriptType,
					pageCount: projects.pageCount,
					updatedAt: projects.updatedAt,
					role: projectMembers.role,
					owner: users.name
				})
				.from(projectMembers)
				.innerJoin(projects, eq(projects.id, projectMembers.projectId))
				.innerJoin(owners, and(eq(owners.projectId, projects.id), eq(owners.role, 'owner')))
				.innerJoin(users, eq(users.id, owners.userId))
				.where(eq(projectMembers.userId, writer.id))
				// The id settles ties, so projects edited at the same moment keep their order.
				.orderBy(desc(projects.updatedAt), projects.id);
			return rows.map(({ role, owner, ...project }) => ({
				...project,
				sharedBy: role === 'owner' ? null : owner
			}));
		},

		/** A new project, owned by the writer. */
		create: (fields: { title: string; scriptType: string }) => createOwned(fields),

		/**
		 * Gives the project a new title, already checked (project-title.ts), and counts as an edit, so
		 * it moves to the top of the list (story 1.7).
		 */
		async rename(projectId: string, title: string): Promise<void> {
			await open(projectId);
			await db
				.update(projects)
				.set({ title, updatedAt: sql`now()` })
				.where(eq(projects.id, projectId));
		},

		/**
		 * Owner only. A new project called "<title> (copy)", owned by the writer, with what the project
		 * has so far: its script type and page count. Its script, title page, notes and cards are copied
		 * too as each arrives (Epics 2 and 6), but never its revisions, comments or co-writer (story 1.7).
		 */
		async duplicate(projectId: string): Promise<Project> {
			const { project } = await open(projectId, 'owner');
			return createOwned({
				title: copyTitle(project.title),
				scriptType: project.scriptType,
				pageCount: project.pageCount
			});
		},

		/** Owner only. Makes the writer who signs in with `email` the project's co-writer. */
		async addCoWriter(projectId: string, email: string): Promise<AddCoWriterResult> {
			await open(projectId, 'owner');
			// Better Auth saves emails in lower case.
			const [coWriter] = await db
				.select()
				.from(users)
				.where(eq(users.email, email.trim().toLowerCase()));
			if (!coWriter || !isAllowed(allowedEmails, coWriter)) return 'not-signed-in';
			if (coWriter.id === writer.id) return 'is-owner';
			// The database allows one co-writer per project. If another request added one first, even
			// a moment ago, nothing is added here.
			const added = await db
				.insert(projectMembers)
				.values({ projectId, userId: coWriter.id, role: 'co-writer' })
				.onConflictDoNothing()
				.returning();
			if (added.length) return 'added';
			const [already] = await db
				.select()
				.from(projectMembers)
				.where(
					and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, coWriter.id))
				);
			return already ? 'already-co-writer' : 'has-co-writer';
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
