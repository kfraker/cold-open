// Story 2.6 and threat T15: saving a project's script through the access module, against a real
// Postgres (the unit tests' throwaway database), so the database's own rules are tested too,
// including two saves at the same moment.
import { randomUUID } from 'node:crypto';
import { isHttpError } from '@sveltejs/kit';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Step, Transform } from '@tiptap/pm/transform';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { authorAt, isAuthors } from '../editor/authors.ts';
import { MAX_STEPS, scriptSchema } from '../editor/script-doc.ts';
import { scriptType } from '../script-types.ts';
import { projects, revisions, scriptChanges, scripts } from './db/project-tables.ts';
import * as schema from './db/schema.ts';
import {
	FOLD_EVERY,
	forgetScripts,
	KEEP_AFTER_FOLD,
	NOT_FOUND,
	projectsFor,
	type Database
} from './projects.ts';

const client = postgres(inject('databaseUrl'), { max: 8, onnotice: () => {} });
const db: Database = drizzle(client, { schema });
afterAll(() => client.end());
// Each test starts as a server that has just started, unless it says otherwise.
beforeEach(() => forgetScripts());

const feature = scriptType('feature')!;
const pm = scriptSchema(feature);

const allowedEmails = new Set<string>();
async function signedIn(name: string) {
	const email = `${name}-${randomUUID()}@example.com`;
	const [user] = await db
		.insert(schema.users)
		.values({ id: randomUUID(), name, email, emailVerified: true })
		.returning();
	allowedEmails.add(email);
	return { ...user!, projects: projectsFor(db, user!, allowedEmails) };
}

/** An owner's new project with a co-writer, and someone who isn't on it. */
async function project() {
	const owner = await signedIn('owner');
	const partner = await signedIn('partner');
	const stranger = await signedIn('stranger');
	const { id } = await owner.projects.create({ title: 'Night Shift', scriptType: 'feature' });
	expect(await owner.projects.addCoWriter(id, partner.email)).toBe('added');
	return { owner, partner, stranger, id };
}

/** The HTTP status and message a call failed with. */
async function status(call: Promise<unknown>) {
	const failure = await call.then(
		() => undefined,
		(e: unknown) => e
	);
	if (!isHttpError(failure)) throw new Error(`expected an HTTP error, got ${String(failure)}`);
	return { status: failure.status, message: failure.body.message };
}

/** A script from its saved JSON. */
const docOf = (json: unknown) => pm.nodeFromJSON(json);
/** The text of each line. */
const lines = (doc: PmNode) => {
	const result: string[] = [];
	doc.forEach((line) => result.push(line.textContent));
	return result;
};

/** An editor's changes: typing `text` at the end of the first line of `doc`, one step a letter. */
function typing(doc: PmNode, text: string) {
	const tr = new Transform(doc);
	for (const char of text) tr.insert(tr.doc.child(0).nodeSize - 1, pm.text(char));
	return { steps: tr.steps.map((step) => step.toJSON()), doc: tr.doc };
}

/** Saves typing `text` as `writer`, from the script they opened. */
async function type(
	writer: Awaited<ReturnType<typeof signedIn>>,
	id: string,
	text: string,
	clientID = writer.id
) {
	const { script } = await writer.projects.openScript(id);
	const { steps } = typing(docOf(script.doc), text);
	return writer.projects.saveScript(id, { version: script.version, clientID, steps });
}

const row = async (id: string) =>
	(await db.select().from(scripts).where(eq(scripts.projectId, id)))[0];
const changeRows = (id: string) =>
	db.select().from(scriptChanges).where(eq(scriptChanges.projectId, id));
const snapshotRows = (id: string) => db.select().from(revisions).where(eq(revisions.projectId, id));

describe('a project’s script', () => {
	it('opens empty, at version 0, until it’s first saved', async () => {
		const { owner, id } = await project();
		const { role, script } = await owner.projects.openScript(id);
		expect(role).toBe('owner');
		expect(script).toEqual({
			version: 0,
			doc: {
				type: 'doc',
				content: [{ type: 'element', attrs: { type: 'sceneHeading', extension: null } }]
			}
		});
		expect(await row(id)).toBeUndefined();
	});

	it('saves changes, each with its writer, and opens as saved for everyone on the project', async () => {
		const { owner, partner, id } = await project();
		expect(await type(owner, id, 'INT. BAR')).toEqual({ result: 'saved', version: 8 });
		expect(await type(partner, id, ' - DAY')).toEqual({ result: 'saved', version: 14 });
		forgetScripts();
		const { script } = await partner.projects.openScript(id);
		expect(script.version).toBe(14);
		expect(lines(docOf(script.doc))).toEqual(['INT. BAR - DAY']);
		expect((await changeRows(id)).map(({ userId, clientId }) => [userId, clientId])).toEqual([
			[owner.id, owner.id],
			[partner.id, partner.id]
		]);
	});

	it('counts saving as an edit, so the project moves to the top of the list', async () => {
		const { owner, id } = await project();
		const other = await owner.projects.create({ title: 'Pilot', scriptType: 'feature' });
		await db
			.update(projects)
			.set({ updatedAt: new Date('2026-01-01') })
			.where(eq(projects.id, id));
		expect((await owner.projects.list())[0]!.id).toBe(other.id);
		await type(owner, id, 'A');
		expect((await owner.projects.list())[0]!.id).toBe(id);
	});

	it("can't be opened or saved by someone who isn't on the project, who learns nothing (T1)", async () => {
		const { owner, stranger, id } = await project();
		await type(owner, id, 'SECRET');
		const notFound = { status: 404, message: NOT_FOUND };
		expect(await status(stranger.projects.openScript(id))).toEqual(notFound);
		const steps = typing(docOf((await owner.projects.openScript(id)).script.doc), 'x').steps;
		const save = { version: 6, clientID: 'c', steps };
		expect(await status(stranger.projects.saveScript(id, save))).toEqual(notFound);
		expect(await status(stranger.projects.saveScript(randomUUID(), save))).toEqual(notFound);
		expect((await row(id))!.version).toBe(6);
	});

	it('can’t be saved once the project is deleted, or the co-writer removed', async () => {
		const { owner, partner, id } = await project();
		await owner.projects.removeCoWriter(id);
		expect((await status(type(partner, id, 'x'))).status).toBe(404);
		await owner.projects.trash(id);
		const save = { version: 0, clientID: 'c', steps: typing(docOf(emptyJSON()), 'x').steps };
		expect((await status(owner.projects.saveScript(id, save))).status).toBe(404);
	});
});

const emptyJSON = () => ({
	type: 'doc',
	content: [{ type: 'element', attrs: { type: 'sceneHeading' } }]
});

describe('two editors saving (spike 2.S)', () => {
	it('tells an editor that’s behind what it hasn’t seen, and takes its changes once it has', async () => {
		const { owner, partner, id } = await project();
		const opened = (await partner.projects.openScript(id)).script;
		await type(owner, id, 'INT. BAR', 'tab-1');
		// The partner typed on the script as they opened it, before the owner's changes.
		const theirs = typing(docOf(opened.doc), '!');
		const result = await partner.projects.saveScript(id, {
			version: 0,
			clientID: 'tab-2',
			steps: theirs.steps
		});
		expect(result).toMatchObject({ result: 'behind', version: 8 });
		if (result.result !== 'behind') return;
		expect(result.steps).toHaveLength(8);
		expect(result.clientIDs).toEqual(Array(8).fill('tab-1'));
		// As their editor would: the owner's changes, then theirs again on top.
		let doc = docOf(opened.doc);
		for (const step of result.steps) doc = new Transform(doc).step(Step.fromJSON(pm, step)).doc;
		const again = typing(doc, '!');
		expect(
			await partner.projects.saveScript(id, { version: 8, clientID: 'tab-2', steps: again.steps })
		).toEqual({ result: 'saved', version: 9 });
		expect(lines(docOf((await owner.projects.openScript(id)).script.doc))).toEqual(['INT. BAR!']);
	});

	it('knows its own changes when they come back, if the answer to a save was lost', async () => {
		const { owner, id } = await project();
		const save = { version: 0, clientID: 'tab-1', steps: typing(docOf(emptyJSON()), 'AB').steps };
		expect(await owner.projects.saveScript(id, save)).toEqual({ result: 'saved', version: 2 });
		// The same save again, as a retry would send it.
		expect(await owner.projects.saveScript(id, save)).toEqual({
			result: 'behind',
			version: 2,
			steps: save.steps,
			clientIDs: ['tab-1', 'tab-1']
		});
		expect((await row(id))!.version).toBe(2);
	});

	it('saves only one of two saves from the same version at the same moment', async () => {
		const { owner, partner, id } = await project();
		await type(owner, id, 'A');
		const results = await Promise.all([
			owner.projects.saveScript(id, {
				version: 1,
				clientID: 'one',
				steps: typing(docOf((await owner.projects.openScript(id)).script.doc), 'B').steps
			}),
			partner.projects.saveScript(id, {
				version: 1,
				clientID: 'two',
				steps: typing(docOf((await partner.projects.openScript(id)).script.doc), 'C').steps
			})
		]);
		expect(results.map((r) => r.result).sort()).toEqual(['behind', 'saved']);
		expect((await row(id))!.version).toBe(2);
		expect(await changeRows(id)).toHaveLength(2);
	});

	it('saves only one even when the second save had already read the script', async () => {
		const { owner, partner, id } = await project();
		await type(owner, id, 'A');
		const doc = docOf((await owner.projects.openScript(id)).script.doc);
		// Both servers know the script at version 1 before either saves.
		const first = owner.projects.saveScript(id, {
			version: 1,
			clientID: 'one',
			steps: typing(doc, 'B').steps
		});
		const second = partner.projects.saveScript(id, {
			version: 1,
			clientID: 'two',
			steps: typing(doc, 'C').steps
		});
		const results = await Promise.all([first, second]);
		expect(results.filter((r) => r.result === 'saved')).toHaveLength(1);
		const behind = results.find((r) => r.result === 'behind');
		expect(behind).toMatchObject({ version: 2, steps: [expect.anything()] });
	});

	it('gives a save that’s behind the version its changes move it to, even if another lands meanwhile', async () => {
		const { owner, partner, id } = await project();
		await type(owner, id, 'AB', 'tab-1');
		// The partner's server, where another save lands just before it reads the changes it's missing.
		let landed = false;
		const racing = new Proxy(db, {
			get(target, key, receiver) {
				if (key !== 'select') return Reflect.get(target, key, receiver);
				return (...args: Parameters<Database['select']>) => {
					const builder = target.select(...args);
					const from = builder.from.bind(builder);
					return Object.assign(builder, {
						from: (table: Parameters<typeof from>[0]) => {
							const query = from(table);
							if (table !== scriptChanges) return query;
							const run = query.then.bind(query);
							return Object.assign(query, {
								then: async (...handlers: Parameters<typeof run>) => {
									if (!landed) {
										landed = true;
										expect((await type(owner, id, 'CD', 'tab-1')).result).toBe('saved');
									}
									return run(...handlers);
								}
							});
						}
					});
				};
			}
		});
		const result = await projectsFor(racing, partner, allowedEmails).saveScript(id, {
			version: 0,
			clientID: 'tab-2',
			steps: typing(docOf(emptyJSON()), '!').steps
		});
		expect(landed).toBe(true);
		expect(result).toMatchObject({ result: 'behind', version: 4 });
		if (result.result === 'behind') expect(result.steps).toHaveLength(4);
	});

	it('keeps and passes on the changes only as read, not anything else sent with them', async () => {
		const { owner, partner, id } = await project();
		const [step] = typing(docOf(emptyJSON()), 'A').steps;
		const padded = { ...(step as object), note: 'x'.repeat(1000) };
		expect(
			await owner.projects.saveScript(id, { version: 0, clientID: 'tab-1', steps: [padded] })
		).toEqual({ result: 'saved', version: 1 });
		expect((await changeRows(id))[0]!.steps).toEqual([step]);
		const result = await partner.projects.saveScript(id, {
			version: 0,
			clientID: 'tab-2',
			steps: typing(docOf(emptyJSON()), 'B').steps
		});
		expect(result).toMatchObject({ result: 'behind', steps: [step] });
	});

	it('is told it’s gone if it claims a version the script never had', async () => {
		const { owner, id } = await project();
		await type(owner, id, 'A');
		const save = { version: 5, clientID: 'c', steps: typing(docOf(emptyJSON()), 'x').steps };
		expect(await owner.projects.saveScript(id, save)).toEqual({ result: 'gone' });
	});
});

describe('changes that don’t fit (threat T15)', () => {
	const refused = async (steps: unknown[], version = 0) => {
		const { owner, id } = await project();
		const result = await status(owner.projects.saveScript(id, { version, clientID: 'c', steps }));
		expect(await row(id)).toBeUndefined();
		return result;
	};

	it('refuses a save with no changes, or too many', async () => {
		expect(await refused([])).toEqual({
			status: 400,
			message: `A save has 1 to ${MAX_STEPS} changes.`
		});
		const many = Array(MAX_STEPS + 1).fill(typing(docOf(emptyJSON()), 'x').steps[0]);
		expect((await refused(many)).status).toBe(400);
	});

	it('refuses a step that isn’t one, or doesn’t apply', async () => {
		expect((await refused([{ stepType: 'teleport' }])).message).toMatch(/That isn't a change/);
		const far = new Transform(
			pm.node('doc', null, [pm.node('element', null, pm.text('x'.repeat(40)))])
		)
			.delete(20, 30)
			.steps[0]!.toJSON();
		expect((await refused([far])).message).toMatch(/A change doesn't apply/);
	});

	it('refuses an element the script type doesn’t have', async () => {
		const tr = new Transform(docOf(emptyJSON())).setNodeAttribute(0, 'type', 'song');
		expect(await refused([tr.steps[0]!.toJSON()])).toEqual({
			status: 400,
			message: "Line 1 isn't an element of this script type."
		});
	});

	it('is an error on our side for a project whose type isn’t known', async () => {
		const { owner, id } = await project();
		await db.update(projects).set({ scriptType: 'opera' }).where(eq(projects.id, id));
		expect(await status(owner.projects.openScript(id))).toEqual({
			status: 500,
			message: 'This script type isn’t available.'
		});
	});

	it('still opens a script kept before its type changed, as it was kept', async () => {
		const { owner, id } = await project();
		await type(owner, id, 'A');
		// As if the type had a "song" element when this was kept, and has since lost it.
		const kept = docOf(emptyJSON()).toJSON() as { content: { attrs: Record<string, unknown> }[] };
		kept.content[0]!.attrs.type = 'song';
		await db.update(scripts).set({ doc: kept }).where(eq(scripts.projectId, id));
		await db.insert(scriptChanges).values({
			projectId: id,
			fromVersion: 1,
			toVersion: 2,
			steps: new Transform(docOf(kept))
				.setNodeAttribute(0, 'extension', 'SUNG')
				.steps.map((step) => step.toJSON()),
			clientId: 'old',
			userId: owner.id
		});
		await db.update(scripts).set({ version: 2, savedVersion: 1 }).where(eq(scripts.projectId, id));
		forgetScripts();
		const { script } = await owner.projects.openScript(id);
		expect(script.version).toBe(2);
		expect(docOf(script.doc).child(0).attrs).toMatchObject({ type: 'song', extension: 'SUNG' });
	});

	it('is an error on our side if the saved copy’s authors can’t be read', async () => {
		const { owner, id } = await project();
		await type(owner, id, 'A');
		await db
			.update(scripts)
			.set({ authors: { broken: true } })
			.where(eq(scripts.projectId, id));
		forgetScripts();
		await expect(owner.projects.openScript(id)).rejects.toThrow('authors are unreadable');
	});
});

describe('folding changes into the saved copy', () => {
	/** Types `count` letters as `writer` in saves of at most MAX_STEPS. */
	async function typeMany(
		writer: Awaited<ReturnType<typeof signedIn>>,
		id: string,
		count: number,
		letter: string
	) {
		while (count > 0) {
			const n = Math.min(count, MAX_STEPS);
			expect((await type(writer, id, letter.repeat(n))).result).toBe('saved');
			count -= n;
		}
	}

	it('folds them in regularly, keeping who wrote what, and the script opens the same', async () => {
		const { owner, partner, id } = await project();
		await typeMany(owner, id, 10, 'a');
		await typeMany(partner, id, FOLD_EVERY - 10, 'b');
		const saved = (await row(id))!;
		expect(saved.savedVersion).toBe(FOLD_EVERY);
		expect(saved.version).toBe(FOLD_EVERY);
		expect(lines(docOf(saved.doc))).toEqual(['a'.repeat(10) + 'b'.repeat(FOLD_EVERY - 10)]);
		expect(isAuthors(saved.authors) && saved.authors).toEqual([
			{ from: 1, to: 11, by: owner.id },
			{ from: 11, to: FOLD_EVERY + 1, by: partner.id }
		]);
		// Opened afresh from the saved copy and the changes after it.
		await typeMany(owner, id, 5, 'c');
		forgetScripts();
		const { script } = await partner.projects.openScript(id);
		expect(script.version).toBe(FOLD_EVERY + 5);
		expect(lines(docOf(script.doc))[0]!.endsWith('bccccc')).toBe(true);
	});

	it('keeps recent changes for an editor catching up, and removes older ones', async () => {
		const { owner, id } = await project();
		await typeMany(owner, id, FOLD_EVERY, 'a');
		// Still kept: an editor at version 0 can catch up.
		expect(await changeRows(id)).toHaveLength(1);
		await typeMany(owner, id, KEEP_AFTER_FOLD + FOLD_EVERY, 'b');
		const kept = await changeRows(id);
		expect(Math.min(...kept.map((change) => change.toVersion))).toBeGreaterThan(FOLD_EVERY);
		const save = { version: 0, clientID: 'old', steps: typing(docOf(emptyJSON()), 'x').steps };
		expect(await owner.projects.saveScript(id, save)).toEqual({ result: 'gone' });
	});

	it('catches up a script it worked out earlier with changes saved by another server', async () => {
		const { owner, partner, id } = await project();
		await type(owner, id, 'AB');
		// Another server saves the partner's change, which this one hasn't seen.
		const doc = docOf((await owner.projects.openScript(id)).script.doc);
		await db.update(scripts).set({ version: 3 }).where(eq(scripts.projectId, id));
		await db.insert(scriptChanges).values({
			projectId: id,
			fromVersion: 2,
			toVersion: 3,
			steps: typing(doc, 'C').steps,
			clientId: 'elsewhere',
			userId: partner.id
		});
		const { script } = await owner.projects.openScript(id);
		expect(script.version).toBe(3);
		expect(lines(docOf(script.doc))).toEqual(['ABC']);
	});
});

describe('what a server remembers of a script', () => {
	it('reads the saved copy again once another server has folded changes into it', async () => {
		const { owner, id } = await project();
		await type(owner, id, 'A');
		// Another server saves and folds "B": this one still has the script at version 1.
		await db
			.update(scripts)
			.set({ doc: docOf((await owner.projects.openScript(id)).script.doc).toJSON(), version: 1 })
			.where(eq(scripts.projectId, id));
		const folded = pm.nodeFromJSON({
			type: 'doc',
			content: [
				{
					type: 'element',
					attrs: { type: 'sceneHeading' },
					content: [{ type: 'text', text: 'AB' }]
				}
			]
		});
		await db
			.update(scripts)
			.set({ doc: folded.toJSON(), savedVersion: 2, version: 2 })
			.where(eq(scripts.projectId, id));
		await db.delete(scriptChanges).where(eq(scriptChanges.projectId, id));
		const { script } = await owner.projects.openScript(id);
		expect(script.version).toBe(2);
		expect(lines(docOf(script.doc))).toEqual(['AB']);
	});

	it('doesn’t trust a script it worked out that’s ahead of the database', async () => {
		const { owner, id } = await project();
		await type(owner, id, 'AB');
		// As if the database were restored from a backup taken before the typing.
		await db
			.update(scripts)
			.set({ doc: docOf(emptyJSON()).toJSON(), savedVersion: 0, version: 0 })
			.where(eq(scripts.projectId, id));
		await db.delete(scriptChanges).where(eq(scriptChanges.projectId, id));
		const { script } = await owner.projects.openScript(id);
		expect(script.version).toBe(0);
		expect(lines(docOf(script.doc))).toEqual(['']);
	});

	it('remembers only the latest scripts, and still opens the others as saved', async () => {
		const owner = await signedIn('owner');
		const ids: string[] = [];
		for (let i = 0; i < 21; i++) {
			const { id } = await owner.projects.create({ title: `Draft ${i}`, scriptType: 'feature' });
			await type(owner, id, `S${i}`);
			ids.push(id);
		}
		for (const [i, id] of ids.entries())
			expect(lines(docOf((await owner.projects.openScript(id)).script.doc))).toEqual([`S${i}`]);
	});
});

describe('duplicating a project (story 2.6)', () => {
	it('copies its script as it is now, with who wrote what, starting again at version 0', async () => {
		const { owner, partner, id } = await project();
		await type(owner, id, 'INT. ');
		await type(partner, id, 'BAR');
		const copy = await owner.projects.duplicate(id);
		const { script } = await owner.projects.openScript(copy.id);
		expect(script.version).toBe(0);
		expect(lines(docOf(script.doc))).toEqual(['INT. BAR']);
		const authors = (await row(copy.id))!.authors;
		expect(isAuthors(authors) && [authorAt(authors, 1), authorAt(authors, 6)]).toEqual([
			owner.id,
			partner.id
		]);
		// The copy is saved from there on its own.
		expect(await type(owner, copy.id, '!')).toEqual({ result: 'saved', version: 1 });
		expect(lines(docOf((await owner.projects.openScript(id)).script.doc))).toEqual(['INT. BAR']);
	});

	it('copies the script of a copy, as a copy starts again at version 0', async () => {
		const { owner, id } = await project();
		await type(owner, id, 'INT. BAR');
		const copy = await owner.projects.duplicate(id);
		const again = await owner.projects.duplicate(copy.id);
		const { script } = await owner.projects.openScript(again.id);
		expect(lines(docOf(script.doc))).toEqual(['INT. BAR']);
	});

	it('gives a project whose script was never saved an empty one', async () => {
		const { owner, id } = await project();
		const copy = await owner.projects.duplicate(id);
		const { script } = await owner.projects.openScript(copy.id);
		expect(script).toEqual((await owner.projects.openScript(id)).script);
	});
});

describe('which device copies stay (threat T14)', () => {
	it('are of every project the writer is still on, a co-writer’s in Recently deleted included', async () => {
		const { owner, partner, stranger, id: open } = await project();
		const { id: trashed } = await owner.projects.create({ title: 'Binned', scriptType: 'feature' });
		await owner.projects.addCoWriter(trashed, partner.email);
		await owner.projects.trash(trashed);
		const { id: gone } = await owner.projects.create({ title: 'Long gone', scriptType: 'feature' });
		await owner.projects.addCoWriter(gone, partner.email);
		await db
			.update(projects)
			.set({ deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) })
			.where(eq(projects.id, gone));
		const { id: removed } = await owner.projects.create({ title: 'Solo', scriptType: 'feature' });
		await owner.projects.addCoWriter(removed, partner.email);
		await owner.projects.removeCoWriter(removed);
		// Recently deleted can still be restored, with its co-writer, so their copy stays too.
		expect((await partner.projects.onDevice()).sort()).toEqual([open, trashed].sort());
		expect((await owner.projects.onDevice()).sort()).toEqual([open, trashed, removed].sort());
		expect(await stranger.projects.onDevice()).toEqual([]);
	});
});

describe('the database itself', () => {
	it('refuses a second set of changes from the same version', async () => {
		const { owner, id } = await project();
		await type(owner, id, 'A');
		await expect(
			db.insert(scriptChanges).values({
				projectId: id,
				fromVersion: 0,
				toVersion: 1,
				steps: [],
				clientId: 'c',
				userId: owner.id
			})
		).rejects.toThrow();
	});

	it('removes a script and its changes along with their project', async () => {
		const { owner, id } = await project();
		await type(owner, id, 'A');
		await db.delete(projects).where(eq(projects.id, id));
		expect(await row(id)).toBeUndefined();
		expect(await changeRows(id)).toEqual([]);
	});

	it('removes a script’s snapshots along with their project', async () => {
		const { owner, id } = await project();
		await type(owner, id, 'A');
		const { script } = await owner.projects.openScript(id);
		await owner.projects.saveScript(id, {
			version: script.version,
			clientID: 'me',
			steps: [],
			snapshot: { lost: [] }
		});
		expect(await snapshotRows(id)).toHaveLength(1);
		await db.delete(projects).where(eq(projects.id, id));
		expect(await snapshotRows(id)).toEqual([]);
	});

	it('refuses a snapshot for any other reason, or of a version below 0', async () => {
		const { owner, id } = await project();
		const values = {
			projectId: id,
			version: 0,
			doc: {},
			authors: [],
			reason: 'before-merge' as const,
			userId: owner.id
		};
		await expect(
			db.insert(revisions).values({ ...values, reason: 'whim' as 'before-merge' })
		).rejects.toThrow();
		await expect(db.insert(revisions).values({ ...values, version: -1 })).rejects.toThrow();
		await db.insert(revisions).values(values);
		expect((await snapshotRows(id))[0]?.lost).toEqual([]);
	});
});

describe('snapshots before a merge (story 2.7)', () => {
	it('saves the script as it is as a snapshot before taking merged changes', async () => {
		const { owner, partner, id } = await project();
		await type(owner, id, 'Hello');
		const { script } = await partner.projects.openScript(id);
		const { steps } = typing(docOf(script.doc), '!');
		expect(
			await partner.projects.saveScript(id, {
				version: script.version,
				clientID: 'partner-tab',
				steps,
				snapshot: { lost: [' world', 'NIGHT'] }
			})
		).toEqual({ result: 'saved', version: 6 });
		const [snapshot, ...others] = await snapshotRows(id);
		expect(others).toEqual([]);
		expect(snapshot).toMatchObject({
			version: 5,
			reason: 'before-merge',
			lost: [' world', 'NIGHT'],
			userId: partner.id
		});
		expect(lines(docOf(snapshot!.doc))).toEqual(['Hello']);
		expect(isAuthors(snapshot!.authors)).toBe(true);
		expect(authorAt(snapshot!.authors as never, 1)).toBe(owner.id);
	});

	it('saves no snapshot for a save that’s behind, or without one', async () => {
		const { owner, partner, id } = await project();
		const { script } = await partner.projects.openScript(id);
		await type(owner, id, 'Hello');
		const { steps } = typing(docOf(script.doc), '!');
		const save = { version: script.version, clientID: 'p', steps, snapshot: { lost: [] } };
		expect((await partner.projects.saveScript(id, save)).result).toBe('behind');
		await type(owner, id, '!');
		expect(await snapshotRows(id)).toEqual([]);
	});

	it('saves only a snapshot for a merge that left no changes', async () => {
		const { owner, id } = await project();
		await type(owner, id, 'Hello');
		expect(
			await owner.projects.saveScript(id, {
				version: 5,
				clientID: 'me',
				steps: [],
				snapshot: { lost: ['all of it'] }
			})
		).toEqual({ result: 'saved', version: 5 });
		expect((await row(id))?.version).toBe(5);
		expect(await snapshotRows(id)).toMatchObject([{ version: 5, lost: ['all of it'] }]);
	});

	it('saves only a snapshot of a script never saved, as it opens empty', async () => {
		const { owner, id } = await project();
		const save = { version: 0, clientID: 'me', steps: [], snapshot: { lost: ['x'] } };
		expect(await owner.projects.saveScript(id, save)).toEqual({ result: 'saved', version: 0 });
		expect(await snapshotRows(id)).toMatchObject([{ version: 0 }]);
	});

	it('tells a snapshot alone that’s behind what it hasn’t seen, and saves none', async () => {
		const { owner, id } = await project();
		await type(owner, id, 'Hello');
		const save = { version: 2, clientID: 'me', steps: [], snapshot: { lost: [] } };
		expect(await owner.projects.saveScript(id, save)).toMatchObject({
			result: 'behind',
			version: 5
		});
		expect(await snapshotRows(id)).toEqual([]);
	});

	it('saves no snapshot alone if another save lands while it’s read', async () => {
		const { owner, partner, id } = await project();
		await type(owner, id, 'Hello');
		// The partner's server has the script at 5; another save moves it on before the snapshot.
		await partner.projects.openScript(id);
		await db.update(scripts).set({ version: 6 }).where(eq(scripts.projectId, id));
		const save = { version: 5, clientID: 'p', steps: [], snapshot: { lost: [] } };
		const answer = await partner.projects.saveScript(id, save);
		expect(answer.result).not.toBe('saved');
		expect(await snapshotRows(id)).toEqual([]);
	});

	it('can’t be saved by someone who isn’t on the project (T1)', async () => {
		const { stranger, id } = await project();
		const save = { version: 0, clientID: 's', steps: [], snapshot: { lost: [] } };
		expect((await status(stranger.projects.saveScript(id, save))).status).toBe(404);
		expect(await snapshotRows(id)).toEqual([]);
	});
	describe('one snapshot for merges close together (threat T15)', () => {
		const lostAt = (version: number, lost: string[]) => ({
			version,
			clientID: 'me',
			steps: [],
			snapshot: { lost }
		});

		it('adds what a second merge of the same version lost to the first snapshot', async () => {
			const { owner, id } = await project();
			await type(owner, id, 'Hello');
			expect((await owner.projects.saveScript(id, lostAt(5, ['a']))).result).toBe('saved');
			await db
				.update(revisions)
				.set({ createdAt: new Date(Date.now() - 3_600_000) })
				.where(eq(revisions.projectId, id));
			expect((await owner.projects.saveScript(id, lostAt(5, ['b']))).result).toBe('saved');
			expect(await owner.projects.saveScript(id, lostAt(5, []))).toEqual({
				result: 'saved',
				version: 5
			});
			expect(await snapshotRows(id)).toMatchObject([{ version: 5, lost: ['a', 'b'] }]);
		});

		it('joins a later version’s merge within a minute, and starts a new one after', async () => {
			const { owner, partner, id } = await project();
			await type(owner, id, 'Hello');
			await partner.projects.saveScript(id, lostAt(5, ['a']));
			await type(owner, id, '!');
			await partner.projects.saveScript(id, lostAt(6, ['b']));
			expect(await snapshotRows(id)).toMatchObject([{ version: 5, lost: ['a', 'b'] }]);
			await db
				.update(revisions)
				.set({ createdAt: new Date(Date.now() - 2 * 60_000) })
				.where(eq(revisions.projectId, id));
			await type(owner, id, '?');
			await partner.projects.saveScript(id, lostAt(7, ['c']));
			const rows = await snapshotRows(id);
			expect(rows.map((r) => [r.version, r.lost]).sort()).toEqual([
				[5, ['a', 'b']],
				[7, ['c']]
			]);
		});

		it('keeps each writer’s snapshots apart', async () => {
			const { owner, partner, id } = await project();
			await type(owner, id, 'Hello');
			await owner.projects.saveScript(id, lostAt(5, ['mine']));
			await partner.projects.saveScript(id, lostAt(5, ['theirs']));
			const rows = await snapshotRows(id);
			expect(rows.map((r) => r.lost).sort()).toEqual([['mine'], ['theirs']]);
		});

		it('keeps the joined text within the limits', async () => {
			const { owner, id } = await project();
			await type(owner, id, 'Hello');
			const many = Array.from({ length: MAX_STEPS }, (_, i) => `${i}`);
			await owner.projects.saveScript(id, lostAt(5, many));
			await owner.projects.saveScript(id, lostAt(5, ['one more']));
			expect((await snapshotRows(id))[0]?.lost).toHaveLength(MAX_STEPS);
		});
	});
});
