import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScriptLock } from './one-tab.ts';

// One tab edits a script at a time (story 2.6), with the browser's own Web Locks. Two locks on
// one page stand for two tabs: the browser treats them alike.

let projects = 0;
const project = () => `project-${++projects}-${Math.random()}`;
const later = (ms: number) => new Promise((done) => setTimeout(done, ms));

afterEach(() => vi.restoreAllMocks());

describe('one tab editing a script', () => {
	it('is the first to open it; another can’t until it lets go', async () => {
		const id = project();
		const first = new ScriptLock(id, { onlost: async () => {} });
		const second = new ScriptLock(id, { onlost: async () => {} });
		expect(await first.claim()).toBe(true);
		expect(first.held).toBe(true);
		expect(await second.claim()).toBe(false);
		expect(second.held).toBe(false);
		// Another project is another script.
		const other = new ScriptLock(project(), { onlost: async () => {} });
		expect(await other.claim()).toBe(true);
		await first.release();
		expect(first.held).toBe(false);
		expect(await second.claim()).toBe(true);
		for (const lock of [second, other]) await lock.release();
	});

	it('hands it over to a tab that takes it, once it has saved what it has', async () => {
		const id = project();
		const order: string[] = [];
		const first = new ScriptLock(id, {
			onlost: async () => {
				order.push('saving');
				await later(50);
				order.push('saved');
			}
		});
		const second = new ScriptLock(id, { onlost: async () => {} });
		await first.claim();
		await second.take();
		order.push('taken');
		expect(order).toEqual(['saving', 'saved', 'taken']);
		expect(first.held).toBe(false);
		expect(second.held).toBe(true);
		// And back again.
		await first.take();
		expect(first.held).toBe(true);
		expect(second.held).toBe(false);
		for (const lock of [first, second]) await lock.release();
	});

	it('takes it at once if the other tab has gone meanwhile', async () => {
		const id = project();
		const first = new ScriptLock(id, { onlost: async () => {} });
		await first.claim();
		await first.release();
		const second = new ScriptLock(id, { onlost: async () => {}, handover: 60_000 });
		await second.take();
		expect(second.held).toBe(true);
		await second.release();
	});

	it('goes ahead after a while if the other tab never says it has saved', async () => {
		const id = project();
		const onlost = vi.fn(() => new Promise<void>(() => {}));
		const first = new ScriptLock(id, { onlost });
		const second = new ScriptLock(id, { onlost: async () => {}, handover: 100 });
		await first.claim();
		const start = performance.now();
		await second.take();
		expect(performance.now() - start).toBeGreaterThanOrEqual(90);
		expect(onlost).toHaveBeenCalledOnce();
		expect(second.held).toBe(true);
		for (const lock of [first, second]) await lock.release();
	});

	it('says nothing once it has let go, even if it was taken meanwhile', async () => {
		const id = project();
		const onlost = vi.fn(async () => {});
		const first = new ScriptLock(id, { onlost });
		await first.claim();
		const second = new ScriptLock(id, { onlost: async () => {}, handover: 100 });
		// Taken as the first tab leaves, which says it can go ahead: the first doesn't save again.
		const taking = second.take();
		void first.release();
		const start = performance.now();
		await taking;
		expect(performance.now() - start).toBeLessThan(90);
		expect(onlost).not.toHaveBeenCalled();
		expect(second.held).toBe(true);
		await second.release();
		// Letting go twice, or never having had it, is fine.
		await second.release();
		await new ScriptLock(project(), { onlost }).release();
	});

	it('tells the other tab it has saved even if saving failed', async () => {
		const id = project();
		const first = new ScriptLock(id, { onlost: () => Promise.reject(new Error('offline')) });
		const second = new ScriptLock(id, { onlost: async () => {}, handover: 60_000 });
		await first.claim();
		await second.take();
		expect(second.held).toBe(true);
		for (const lock of [first, second]) await lock.release();
	});

	it('says nothing more if it leaves while saving for a tab that took it', async () => {
		const id = project();
		let leave = () => {};
		const first = new ScriptLock(id, {
			onlost: async () => {
				leave();
				await later(20);
			}
		});
		leave = () => void first.release();
		const second = new ScriptLock(id, { onlost: async () => {}, handover: 60_000 });
		await first.claim();
		// The first tab left as it saved, and said so then, rather than to a closed channel after.
		await second.take();
		expect(second.held).toBe(true);
		await later(40);
		await second.release();
	});

	it('lets go at once of a hold granted only after it had let go', async () => {
		const id = project();
		const first = new ScriptLock(id, { onlost: async () => {} });
		await first.claim();
		const second = new ScriptLock(id, { onlost: async () => {}, handover: 50 });
		// Taking over, then leaving before the browser grants it (code review).
		const taking = second.take();
		await second.release();
		await taking;
		expect(second.held).toBe(false);
		await first.release();
		const third = new ScriptLock(id, { onlost: async () => {} });
		expect(await third.claim()).toBe(true);
		await third.release();
		// Taking over once it has let go does nothing.
		await second.take();
		expect(second.held).toBe(false);
	});

	it('takes it from a tab that got in first, after it looked free', async () => {
		const id = project();
		const first = new ScriptLock(id, { onlost: async () => {} });
		await first.claim();
		// As if the first tab claimed it just after the second looked (code review).
		vi.spyOn(navigator.locks, 'query').mockResolvedValueOnce({ held: [], pending: [] });
		const second = new ScriptLock(id, { onlost: async () => {}, handover: 60_000 });
		await second.take();
		expect(second.held).toBe(true);
		expect(first.held).toBe(false);
		for (const lock of [first, second]) await lock.release();
	});

	it('edits in every tab in a browser that can’t keep a script to one', async () => {
		const locks = Object.getOwnPropertyDescriptor(Navigator.prototype, 'locks')!;
		Object.defineProperty(Navigator.prototype, 'locks', {
			configurable: true,
			get: () => undefined
		});
		try {
			const id = project();
			const first = new ScriptLock(id, { onlost: async () => {} });
			const second = new ScriptLock(id, { onlost: async () => {} });
			expect(await first.claim()).toBe(true);
			expect(await second.claim()).toBe(true);
			await second.take();
			expect(first.held && second.held).toBe(true);
			await first.release();
			expect(first.held).toBe(false);
			expect(await first.claim()).toBe(false);
		} finally {
			Object.defineProperty(Navigator.prototype, 'locks', locks);
		}
	});
});
