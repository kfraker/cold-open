// A throwaway Postgres for the unit tests that need a real database (story 1.4: the project access
// rules, which rely on the database's own constraints). Vitest runs this once before the server
// tests (vite.config.ts), and gives them the address through `inject('databaseUrl')`.
//
// It uses whatever Postgres listens on UNIT_TEST_DATABASE_PORT: CI's Postgres service
// (.github/workflows/ci.yml), or else a real Postgres 18 from node_modules (embedded-postgres, as
// in e2e/test-database.ts), started here and stopped afterwards. Either way the tests get a fresh,
// fully migrated database of their own, so no leftovers from an earlier run can pass a test.
import { rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import EmbeddedPostgres from 'embedded-postgres';
import postgres from 'postgres';
import type { TestProject } from 'vitest/node';

/** Not Postgres's usual 5432 or the browser tests' 54329, so neither is ever used by mistake. */
export const UNIT_TEST_DATABASE_PORT = 54328;
const DATABASE = 'cold_open_unit_tests';
const server = (database: string) =>
	`postgres://ci@127.0.0.1:${UNIT_TEST_DATABASE_PORT}/${database}`;

declare module 'vitest' {
	export interface ProvidedContext {
		databaseUrl: string;
	}
}

function listening(): Promise<boolean> {
	return new Promise((resolve) => {
		const socket = connect(UNIT_TEST_DATABASE_PORT, '127.0.0.1');
		socket.once('connect', () => {
			socket.end();
			resolve(true);
		});
		socket.once('error', () => resolve(false));
	});
}

async function startEmbedded(): Promise<EmbeddedPostgres> {
	const databaseDir = join(tmpdir(), 'cold-open-unit-test-database');
	rmSync(databaseDir, { recursive: true, force: true });
	const embedded = new EmbeddedPostgres({
		databaseDir,
		port: UNIT_TEST_DATABASE_PORT,
		user: 'ci',
		password: 'unused',
		// Like CI's Postgres: no password, and only reachable from this computer.
		initdbFlags: ['--auth=trust'],
		postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
		// Kept when it stops (Windows can still hold its files then); cleared at the next start instead.
		persistent: true,
		onLog: () => {},
		onError: (error) => console.error(error)
	});
	await embedded.initialise();
	await embedded.start();
	return embedded;
}

export default async function setup(project: TestProject) {
	const embedded = (await listening()) ? undefined : await startEmbedded();

	const admin = postgres(server('postgres'), { max: 1, onnotice: () => {} });
	await admin.unsafe(`drop database if exists ${DATABASE} with (force)`);
	await admin.unsafe(`create database ${DATABASE}`);
	await admin.end();

	const sql = postgres(server(DATABASE), { max: 1, onnotice: () => {} });
	await migrate(drizzle(sql), { migrationsFolder: 'drizzle' });
	await sql.end();

	project.provide('databaseUrl', server(DATABASE));
	return async () => {
		await embedded?.stop();
	};
}
