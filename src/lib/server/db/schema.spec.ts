// The sign-in tables must hold every field Better Auth reads and writes, or sign-in breaks only
// when it runs. This checks them against Better Auth's own list of fields.
import { getAuthTables } from 'better-auth/db';
import { getTableColumns } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { projectMembers, projects, revisions, scriptChanges, scripts } from './project-tables.ts';
import * as schema from './schema';

/** Our table for each Better Auth model (the adapter's `usePlural`). */
const TABLES = {
	user: schema.users,
	session: schema.sessions,
	account: schema.accounts,
	verification: schema.verifications
};

describe('the sign-in tables', () => {
	const models = getAuthTables({});

	it('cover every model Better Auth uses', () => {
		expect(Object.keys(models).sort()).toEqual(Object.keys(TABLES).sort());
	});

	for (const [model, table] of Object.entries(TABLES)) {
		it(`${model}: have every field, required where Better Auth requires it`, () => {
			const columns = getTableColumns(table);
			const fields = models[model]!.fields;
			for (const [field, definition] of Object.entries(fields)) {
				expect(columns, `${model}.${field}`).toHaveProperty(field);
				if (definition.required) expect(columns[field as keyof typeof columns]!.notNull).toBe(true);
			}
			expect(columns).toHaveProperty('id');
			expect(columns.id.primary).toBe(true);
		});
	}

	it("delete a writer's sessions and Google account with them", () => {
		for (const table of [schema.sessions, schema.accounts]) {
			const [foreignKey] = getTableConfig(table).foreignKeys;
			const reference = foreignKey!.reference();
			expect(reference.foreignTable).toBe(schema.users);
			expect(reference.columns.map((c) => c.name)).toEqual(['user_id']);
			expect(foreignKey!.onDelete).toBe('cascade');
		}
	});

	it('index what sign-in looks things up by, and allow one row per Google account', () => {
		const indexes = (table: Parameters<typeof getTableConfig>[0]) =>
			getTableConfig(table).indexes.map((i) => i.config.name);
		expect(indexes(schema.sessions)).toEqual(['sessions_user_id_idx']);
		expect(indexes(schema.accounts)).toEqual([
			'accounts_user_id_idx',
			'accounts_provider_account_idx'
		]);
		expect(indexes(schema.verifications)).toEqual(['verifications_identifier_idx']);
		const unique = getTableConfig(schema.accounts).indexes.find((i) => i.config.unique);
		expect(unique?.config.columns.map((c) => ('name' in c ? c.name : ''))).toEqual([
			'provider_id',
			'account_id'
		]);
	});

	it('make emails and session tokens unique', () => {
		expect(schema.users.email.isUnique).toBe(true);
		expect(schema.sessions.token.isUnique).toBe(true);
	});
});

describe('project memberships (story 1.4)', () => {
	it('go with their project, and keep a writer who is on one from being deleted', () => {
		const references = getTableConfig(projectMembers).foreignKeys.map((foreignKey) => {
			const reference = foreignKey.reference();
			return {
				columns: reference.columns.map((c) => c.name),
				table: reference.foreignTable,
				onDelete: foreignKey.onDelete
			};
		});
		expect(references).toEqual([
			{ columns: ['project_id'], table: projects, onDelete: 'cascade' },
			{ columns: ['user_id'], table: schema.users, onDelete: 'restrict' }
		]);
	});
});

describe('projects (story 1.5)', () => {
	it('declare that a page count is never negative, and a title never blank (story 1.6)', () => {
		expect(getTableConfig(projects).checks.map((c) => c.name)).toEqual([
			'projects_page_count_check',
			'projects_title_check'
		]);
	});
});

describe('scripts (story 2.6)', () => {
	const references = (table: Parameters<typeof getTableConfig>[0]) =>
		getTableConfig(table).foreignKeys.map((foreignKey) => {
			const reference = foreignKey.reference();
			return {
				columns: reference.columns.map((c) => c.name),
				table: reference.foreignTable,
				onDelete: foreignKey.onDelete
			};
		});

	it('go with their project, and their changes with them', () => {
		expect(references(scripts)).toEqual([
			{ columns: ['project_id'], table: projects, onDelete: 'cascade' }
		]);
		expect(references(scriptChanges)).toEqual([
			{ columns: ['project_id'], table: scripts, onDelete: 'cascade' }
		]);
	});

	it('declare versions that only move on, and one set of changes from each version', () => {
		expect(getTableConfig(scripts).checks.map((c) => c.name)).toEqual(['scripts_versions_check']);
		const changes = getTableConfig(scriptChanges);
		expect(changes.checks.map((c) => c.name)).toEqual(['script_changes_versions_check']);
		expect(changes.primaryKeys.map((key) => key.getName())).toEqual(['script_changes_pk']);
	});
	it('keep snapshots with their project, found by project and time (story 2.7)', () => {
		expect(references(revisions)).toEqual([
			{ columns: ['project_id'], table: projects, onDelete: 'cascade' }
		]);
		const config = getTableConfig(revisions);
		expect(config.checks.map((c) => c.name)).toEqual([
			'revisions_reason_check',
			'revisions_version_check'
		]);
		expect(config.indexes.map((i) => i.config.name)).toEqual(['revisions_project_id_idx']);
	});
});
