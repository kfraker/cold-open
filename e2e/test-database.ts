// A throwaway Postgres for running the browser tests on a computer without one (story 1.2). The
// embedded-postgres package brings real Postgres 18 programs in node_modules: nothing to install
// on the computer itself. It listens where the tests expect a database (e2e/settings.ts), starts
// empty, and is wiped at the next run. The migrations are applied before every run by
// accounts.setup.ts, so a copy left running from an earlier run gets new ones too.
//
// playwright.config.ts starts it only if nothing is listening there already. In CI, a Postgres
// service already is (see .github/workflows/ci.yml), so this never runs there.
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { TEST_DATABASE_PORT } from './settings.ts';

// Only one can run at a time, since it holds the port, so the last run's files can go.
const databaseDir = join(tmpdir(), 'cold-open-test-database');
rmSync(databaseDir, { recursive: true, force: true });

const quiet = () => {};
const server = new EmbeddedPostgres({
	databaseDir,
	port: TEST_DATABASE_PORT,
	user: 'ci',
	password: 'unused',
	// Like CI's Postgres: no password, and only reachable from this computer.
	initdbFlags: ['--auth=trust'],
	postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
	persistent: false,
	onLog: quiet,
	onError: (error) => console.error(error)
});
await server.initialise();
await server.start();
await server.createDatabase('cold_open_sandbox');
console.log(`Test database (Postgres 18, throwaway) ready on 127.0.0.1:${TEST_DATABASE_PORT}`);

const stop = async () => {
	await server.stop();
	process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
