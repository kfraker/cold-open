// A throwaway Postgres for the unit tests that need a real database (story 1.4: the project access
// rules, which rely on the database's own constraints). Vitest runs this once before the server
// tests (vite.config.ts), and gives them the address through `inject('databaseUrl')`.
//
// It uses whatever Postgres listens on UNIT_TEST_DATABASE_PORT: CI's Postgres service
// (.github/workflows/ci.yml), or else a real Postgres 18 from node_modules (embedded-postgres, as
// in e2e/test-database.ts), started here and stopped afterwards. Either way each run gets a fresh,
// fully migrated database of its own, named for its process and dropped afterwards, so neither
// leftovers from an earlier run nor a run going on at the same time can affect a test.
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
const DATABASE = `cold_open_unit_tests_${process.pid}`;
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

async function asAdmin(statement: string) {
	const admin = postgres(server('postgres'), { max: 1, onnotice: () => {} });
	try {
		await admin.unsafe(statement);
	} finally {
		await admin.end();
	}
}

export default async function setup(project: TestProject) {
	const embedded = (await listening()) ? undefined : await startEmbedded();
	const teardown = async () => {
		if (embedded) await embedded.stop();
		else await asAdmin(`drop database if exists ${DATABASE} with (force)`);
	};
	// Found in review (PR #46): if anything below fails, Vitest never runs the teardown, so a
	// Postgres started here would be left running.
	try {
		await asAdmin(`drop database if exists ${DATABASE} with (force)`);
		await asAdmin(`create database ${DATABASE}`);
		const sql = postgres(server(DATABASE), { max: 1, onnotice: () => {} });
		try {
			await migrate(drizzle(sql), { migrationsFolder: 'drizzle' });
		} finally {
			await sql.end();
		}
	} catch (error) {
		await teardown();
		throw error;
	}
	project.provide('databaseUrl', server(DATABASE));
	return teardown;
}
