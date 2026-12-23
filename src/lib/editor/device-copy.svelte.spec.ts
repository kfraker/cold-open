import { afterEach, describe, expect, it, vi } from 'vitest';
import { Transform } from '@tiptap/pm/transform';
import { scriptType } from '../script-types.ts';
import type { DeviceCopy } from './device-copy.ts';
import { emptyDoc, scriptSchema } from './script-doc.ts';

// The device copy of unsent changes (story 2.6), in the browser's own IndexedDB.

const load = () => import('./device-copy.ts');

const copy = (
	userId: string,
	projectId: string,
	steps: unknown[] = [{ stepType: 'x' }]
): DeviceCopy => ({
	userId,
	projectId,
	doc: '{"type":"doc"}',
	version: 3,
	clientID: 'tab',
	steps,
	selection: { anchor: 1, head: 1 }
});

afterEach(() => vi.restoreAllMocks());

describe('the device copy', () => {
	// First, while the database isn't open yet: once open, it stays open for the page's life.
	it('keeps nothing, and says so, when the database can’t be opened, then tries again', async () => {
		const { forgetCopy, forgetOtherCopies, keepCopy, readCopy } = await load();
		const open = indexedDB.open.bind(indexedDB);
		const failing = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
			const request = {} as IDBOpenDBRequest;
			queueMicrotask(() => request.onerror?.(new Event('error')));
			return request;
		});
		expect(await keepCopy(copy('fay', 'p'))).toBe(false);
		expect(await readCopy('fay', 'p')).toBeUndefined();
		expect(await forgetCopy('fay', 'p')).toBe(false);
		expect(await forgetOtherCopies('fay', [])).toBe(0);
		failing.mockImplementation(open);
		expect(await keepCopy(copy('fay', 'p'))).toBe(true);
		expect(await readCopy('fay', 'p')).toBeDefined();
	});
	it('keeps, reads back and forgets a writer’s unsent changes, one per project', async () => {
		const { forgetCopy, keepCopy, readCopy } = await load();
		expect(await keepCopy(copy('ann', 'p1'))).toBe(true);
		expect(await keepCopy(copy('ann', 'p1', [{ stepType: 'y' }]))).toBe(true);
		expect(await readCopy('ann', 'p1')).toEqual(copy('ann', 'p1', [{ stepType: 'y' }]));
		expect(await readCopy('ben', 'p1')).toBeUndefined();
		expect(await forgetCopy('ann', 'p1')).toBe(true);
		expect(await readCopy('ann', 'p1')).toBeUndefined();
	});

	it('forgets a writer’s copies of projects they’re no longer on, and nobody else’s (T14)', async () => {
		const { forgetOtherCopies, keepCopy, readCopy } = await load();
		await keepCopy(copy('cat', 'kept'));
		await keepCopy(copy('cat', 'removed'));
		await keepCopy(copy('dan', 'removed'));
		expect(await forgetOtherCopies('cat', ['kept', 'other'])).toBe(1);
		expect(await readCopy('cat', 'kept')).toBeDefined();
		expect(await readCopy('cat', 'removed')).toBeUndefined();
		expect(await readCopy('dan', 'removed')).toBeDefined();
	});

	it('says when it couldn’t keep them', async () => {
		const { keepCopy, readCopy } = await load();
		// A function can't be stored.
		expect(await keepCopy({ ...copy('eve', 'p'), steps: [() => {}] })).toBe(false);
		// The browser stops the write part-way, as when the disk is full.
		vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore) {
			const request = this.get('nothing');
			this.transaction.abort();
			return request;
		});
		expect(await keepCopy(copy('eve', 'p'))).toBe(false);
		expect(await readCopy('eve', 'p')).toBeUndefined();
	});

	it('passes over a copy kept in another shape, as an older version of the app could have', async () => {
		const { keepCopy, readCopy } = await load();
		// Before story 2.6 was finished, the script was kept as an object, not text.
		const older = { ...copy('gus', 'p'), doc: { type: 'doc' } } as unknown as DeviceCopy;
		expect(await keepCopy(older)).toBe(true);
		expect(await readCopy('gus', 'p')).toBeUndefined();
		expect(await keepCopy({ ...copy('gus', 'p'), steps: 'none' as unknown as [] })).toBe(true);
		expect(await readCopy('gus', 'p')).toBeUndefined();
		// Story 2.7: a merge waiting for its snapshot, with what it lost.
		const merged = { ...copy('gus', 'p'), merged: { lost: ['gone'] } };
		expect(await keepCopy(merged)).toBe(true);
		expect(await readCopy('gus', 'p')).toEqual(merged);
		for (const odd of [null, { lost: 'gone' }, { lost: [1] }]) {
			expect(await keepCopy({ ...merged, merged: odd as never })).toBe(true);
			expect(await readCopy('gus', 'p')).toBeUndefined();
		}
		// And how many of its changes the server had confirmed: a whole number up to all of them.
		const saved = { ...copy('gus', 'p'), saved: 1 };
		expect(await keepCopy(saved)).toBe(true);
		expect(await readCopy('gus', 'p')).toEqual(saved);
		for (const odd of [-1, 0.5, 2, '1']) {
			expect(await keepCopy({ ...saved, saved: odd as never })).toBe(true);
			expect(await readCopy('gus', 'p')).toBeUndefined();
		}
	});

	it('says whether a copy can be rebuilt, so one that can’t never stops the script opening', async () => {
		const { canRebuild } = await load();
		const feature = scriptType('feature')!;
		const doc = emptyDoc(feature);
		const typed = new Transform(doc).insert(1, scriptSchema(feature).text('Hi'));
		const good = {
			...copy('hal', 'p'),
			doc: JSON.stringify(doc.toJSON()),
			steps: typed.steps.map((step) => step.toJSON())
		};
		expect(canRebuild(feature, good)).toBe(true);
		// Not a script, a change that isn't one, one that doesn't apply, and a script that isn't text.
		expect(canRebuild(feature, { ...good, doc: '{"type":"poem"}' })).toBe(false);
		expect(canRebuild(feature, { ...good, steps: [{ stepType: 'teleport' }] })).toBe(false);
		const far = new Transform(
			scriptSchema(feature).node('doc', null, [
				scriptSchema(feature).node('element', null, scriptSchema(feature).text('x'.repeat(40)))
			])
		)
			.delete(20, 30)
			.steps[0]!.toJSON();
		expect(canRebuild(feature, { ...good, steps: [far] })).toBe(false);
		expect(canRebuild(feature, { ...good, doc: 'not JSON' })).toBe(false);
	});

	it('forgets a copy only if it was this editor’s, when asked to check', async () => {
		const { forgetCopy, keepCopy, readCopy } = await load();
		await keepCopy(copy('ivy', 'p'));
		// Another tab's copy, kept after this one took the script over (code review): it stays.
		expect(await forgetCopy('ivy', 'p', 'another-tab')).toBe(true);
		expect(await readCopy('ivy', 'p')).toBeDefined();
		expect(await forgetCopy('ivy', 'p', 'tab')).toBe(true);
		expect(await readCopy('ivy', 'p')).toBeUndefined();
		expect(await forgetCopy('ivy', 'p', 'tab')).toBe(true);
	});
});
