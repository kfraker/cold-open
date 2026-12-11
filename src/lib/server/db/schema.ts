// The database schema, as Drizzle table definitions.
//
// After changing it, run `npm run db:generate` and commit the new migration in drizzle/ with
// the change. CI fails if this file and the migrations disagree. Migrations follow the
// expand/contract rules in docs/releasing.md, so the previous release still works on the new schema.
import { sql } from 'drizzle-orm';
import {
	boolean,
	check,
	index,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';

// Sign-in (story 1.2). Better Auth reads and writes these four tables, through its Drizzle adapter,
// by these property names, so each property matches a Better Auth field name. The columns
// themselves are snake_case, like every table here.

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

/** A writer who has signed in at least once. Only allow-listed Google accounts get a row. */
export const users = pgTable('users', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	emailVerified: boolean('email_verified').notNull().default(false),
	image: text('image'),
	/**
	 * The writer's look, a look's id from looks.ts (story 1.3). Empty until they choose one on the
	 * welcome screen, which is how the app knows to show it. An id that's no longer a look reads
	 * as the default, Typewriter.
	 */
	look: text('look'),
	createdAt: createdAt(),
	updatedAt: updatedAt()
});

/**
 * A signed-in browser. The cookie holds the token, signed. Signing out deletes the row, which ends
 * the session on the server, whatever the browser still holds.
 */
export const sessions = pgTable(
	'sessions',
	{
		id: text('id').primaryKey(),
		token: text('token').notNull().unique(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		// Not recorded: IP tracking is off (auth.ts). Kept because Better Auth expects the field.
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(table) => [index('sessions_user_id_idx').on(table.userId)]
);

/**
 * The Google account a writer signs in with. Google's tokens are never kept (auth.ts blanks them),
 * because Cold Open only needs to know who someone is, not to act on their Google account.
 */
export const accounts = pgTable(
	'accounts',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		/** `google`. */
		providerId: text('provider_id').notNull(),
		/** The Google account's own id, which stays the same if its email changes. */
		accountId: text('account_id').notNull(),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
		refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
		scope: text('scope'),
		password: text('password'),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(table) => [
		index('accounts_user_id_idx').on(table.userId),
		uniqueIndex('accounts_provider_account_idx').on(table.providerId, table.accountId)
	]
);

/** Short-lived values, such as the check that a Google sign-in answers the one this app started. */
export const verifications = pgTable(
	'verifications',
	{
		id: text('id').primaryKey(),
		identifier: text('identifier').notNull(),
		value: text('value').notNull(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(table) => [index('verifications_identifier_idx').on(table.identifier)]
);

// Projects (story 1.4). Only src/lib/server/projects.ts reads or writes these two tables, after
// checking the signed-in writer's membership and role; a test fails if anything else does.

/** A script project. Its script, title page, notes and the rest arrive in later epics. */
export const projects = pgTable('projects', {
	id: uuid('id').primaryKey().defaultRandom(),
	title: text('title').notNull(),
	/** A script type's id, such as `feature` (Epic 2). */
	scriptType: text('script_type').notNull(),
	createdAt: createdAt(),
	updatedAt: updatedAt()
});

/** The roles on a project: one owner, and at most one co-writer. */
export const ROLES = ['owner', 'co-writer'] as const;

/**
 * Who can open a project, and as what. A project has exactly one owner, and the database itself
 * refuses a second owner or a second co-writer, so two requests at the same moment can't both
 * add one. Deleting a writer or a project deletes their memberships with it.
 */
export const projectMembers = pgTable(
	'project_members',
	{
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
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
