// The project tables (story 1.4), in a file of their own so access to them can be checked: only
// src/lib/server/projects.ts, which checks the signed-in writer's membership and role first, may
// import this file, and a test fails if anything else does (projects.spec.ts). They're not in the
// app's Drizzle schema (schema.ts) either, so `db.query.projects` doesn't exist.
import { sql } from 'drizzle-orm';
import {
	check,
	index,
	integer,
	jsonb,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';
import { createdAt, updatedAt, users } from './schema.ts';

/** A script project. Its script is in `scripts`; its title page, notes and the rest arrive later. */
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

/**
 * A project's script (story 2.6), saved as ProseMirror's own collaboration keeps it (spike 2.S): a
 * saved copy of the script at `savedVersion`, and every change since in `script_changes`. Each
 * change moves the version on by one, so the script now is the saved copy with the changes after
 * it applied in order. A project has no row here until its script is first saved; until then it's
 * an empty script at version 0. Deleting the project deletes its script.
 */
export const scripts = pgTable(
	'scripts',
	{
		projectId: uuid('project_id')
			.primaryKey()
			.references(() => projects.id, { onDelete: 'cascade' }),
		/** The saved copy: the script at `savedVersion`, as ProseMirror's JSON. */
		doc: jsonb('doc').notNull(),
		/** Who wrote what in the saved copy: stretches of it, each with its writer's id (authors.ts). */
		authors: jsonb('authors').notNull(),
		savedVersion: integer('saved_version').notNull(),
		/** The script's version now: the saved copy's, plus one for each change after it. */
		version: integer('version').notNull(),
		updatedAt: updatedAt()
	},
	(table) => [
		check(
			'scripts_versions_check',
			sql`0 <= ${table.savedVersion} and ${table.savedVersion} <= ${table.version}`
		)
	]
);

/**
 * Changes to a script, as sent by one editor at a time: ProseMirror steps that move it on from
 * `fromVersion` to `toVersion`, with the writer who made them. The key refuses a second set of
 * changes from the same version, so two writers can never both build on it. Once a change is in
 * the saved copy, it's kept a while for an editor that's catching up, then removed (projects.ts).
 */
export const scriptChanges = pgTable(
	'script_changes',
	{
		projectId: uuid('project_id')
			.notNull()
			.references(() => scripts.projectId, { onDelete: 'cascade' }),
		fromVersion: integer('from_version').notNull(),
		toVersion: integer('to_version').notNull(),
		/** The steps, as ProseMirror's JSON. */
		steps: jsonb('steps').notNull(),
		/** The editor that sent them, so it knows them as its own when they come back. */
		clientId: text('client_id').notNull(),
		/**
		 * The writer who made them. Not a reference: who wrote what is a record, kept as it was even if
		 * the account is later removed, as in the saved copy's `authors`.
		 */
		userId: text('user_id').notNull(),
		createdAt: createdAt()
	},
	(table) => [
		primaryKey({ name: 'script_changes_pk', columns: [table.projectId, table.fromVersion] }),
		check('script_changes_versions_check', sql`${table.fromVersion} < ${table.toVersion}`)
	]
);

/** Why a snapshot was saved. Story 7.1 adds automatic ones. */
export const REVISION_REASONS = ['before-merge'] as const;

/**
 * Snapshots of a project's script (story 2.7), to restore later (story 7.4). Before an editor's
 * changes that were merged with others' are saved, such as work held up offline, the server's copy
 * is saved here first, so the merge can be undone, with the text the merge couldn't keep (decision
 * log, 2026-12-18). Deleting the project deletes its snapshots.
 */
export const revisions = pgTable(
	'revisions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		/** The script's version when the snapshot was saved. */
		version: integer('version').notNull(),
		/** The script, as ProseMirror's JSON. */
		doc: jsonb('doc').notNull(),
		/** Who wrote what in it, as in `scripts.authors`. */
		authors: jsonb('authors').notNull(),
		reason: text('reason', { enum: REVISION_REASONS }).notNull(),
		/** The text the merge couldn't keep, which the writer was shown: a list of strings. */
		lost: jsonb('lost').notNull().default([]),
		/**
		 * The writer whose merge it was. Not a reference, so the record stays as it was, as with
		 * `script_changes`.
		 */
		userId: text('user_id').notNull(),
		createdAt: createdAt()
	},
	(table) => [
		index('revisions_project_id_idx').on(table.projectId, table.createdAt),
		check('revisions_reason_check', sql`${table.reason} in ('before-merge')`),
		check('revisions_version_check', sql`${table.version} >= 0`)
	]
);
