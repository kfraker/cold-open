// The project tables (story 1.4), in a file of their own so access to them can be checked: only
// src/lib/server/projects.ts, which checks the signed-in writer's membership and role first, may
// import this file, and a test fails if anything else does (projects.spec.ts). They're not in the
// app's Drizzle schema (schema.ts) either, so `db.query.projects` doesn't exist.
import { sql } from 'drizzle-orm';
import {
	check,
	index,
	integer,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';
import { createdAt, updatedAt, users } from './schema.ts';

/** A script project. Its script, title page, notes and the rest arrive in later epics. */
export const projects = pgTable(
	'projects',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		title: text('title').notNull(),
		/** A script type's id, such as `feature` (Epic 2). */
		scriptType: text('script_type').notNull(),
		/**
		 * How many pages the script runs to, for the project list (story 1.5). The pages are laid out in
		 * the browser, so the editor saves the count with the script (Epic 2). Until then it's 0.
		 */
		pageCount: integer('page_count').notNull().default(0),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		/**
		 * When the owner deleted it (story 1.8), or null while it isn't deleted. A deleted project is
		 * in the owner's Recently deleted for 30 days (TRASH_DAYS, src/lib/trash.ts), and nobody can
		 * open it. After that it's gone, and the daily cleanup removes it for good.
		 */
		deletedAt: timestamp('deleted_at', { withTimezone: true })
	},
	(table) => [
		// Found in review (PR #47): the database refuses a negative page count, whatever saves it.
		check('projects_page_count_check', sql`${table.pageCount} >= 0`),
		// Story 1.6: a title isn't blank or longer than the New project form allows (TITLE_MAX in
		// src/lib/project-title.ts). The form trims every kind of space, this only plain spaces, so
		// whatever the form accepts, this does too.
		check('projects_title_check', sql`char_length(btrim(${table.title})) between 1 and 200`),
		// Story 1.8: the cleanup finds the deleted projects without reading the rest.
		index('projects_deleted_at_idx')
			.on(table.deletedAt)
			.where(sql`${table.deletedAt} is not null`)
	]
);

/** The roles on a project: one owner, and at most one co-writer. */
export const ROLES = ['owner', 'co-writer'] as const;

/**
 * Who can open a project, and as what. A project has exactly one owner, and the database itself
 * refuses a second owner or a second co-writer, so two requests at the same moment can't both
 * add one. Deleting a project deletes its memberships. A writer who is on a project can't be
 * deleted: whatever deletes them must first decide what happens to the project, so a project is
 * never left without an owner (found in review, PR #46).
 */
export const projectMembers = pgTable(
	'project_members',
	{
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'restrict' }),
		role: text('role', { enum: ROLES }).notNull(),
		createdAt: createdAt()
	},
	(table) => [
		primaryKey({ name: 'project_members_pk', columns: [table.projectId, table.userId] }),
		index('project_members_user_id_idx').on(table.userId),
		check('project_members_role_check', sql`${table.role} in ('owner', 'co-writer')`),
		uniqueIndex('project_members_one_owner_idx')
			.on(table.projectId)
			.where(sql`${table.role} = 'owner'`),
		uniqueIndex('project_members_one_co_writer_idx')
			.on(table.projectId)
			.where(sql`${table.role} = 'co-writer'`)
	]
);
