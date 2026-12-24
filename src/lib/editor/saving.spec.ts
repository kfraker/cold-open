import type { Node as PmNode } from '@tiptap/pm/model';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { Step } from '@tiptap/pm/transform';
import { collab } from 'prosemirror-collab';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scriptType } from '../script-types.ts';
import { emptyDoc, MAX_STEPS, scriptSchema } from './script-doc.ts';
import {
	announcement,
	BACKOFF,
	KEEPALIVE_LIMIT,
	Saver,
	SINCE_MAX,
	saveRequest,
	statusText,
	type SaveRequest,
	type SaveStatus,
	type Unsent
} from './saving.ts';

// Autosave (story 2.6): when changes are sent, what's done with each answer, and the status shown.
// A fake server here follows the real one's rules (projects.ts, tested against a real database).

const feature = scriptType('feature')!;
const schema = scriptSchema(feature);

/** The server: the script's changes in order, each with the editor it came from. */
class FakeServer {
	doc: PmNode = emptyDoc(feature);
	steps: { step: unknown; clientID: string }[] = [];
	/** What it answers next, instead of handling the save: a status, a network failure, or nothing. */
	next: (number | 'network' | 'hang')[] = [];
	saves: SaveRequest[] = [];
	/** Changes before this version were folded away: a save built on one is answered "gone". */
	folded = 0;
	/** Snapshots saved before merges, as the server keeps them. */
	snapshots: { version: number; text: string; lost: string[] }[] = [];
	/** What fetching the script answers next, instead of the script: a status or a network failure. */
	nextLatest: (number | 'network' | 'nonsense' | 'not-a-script')[] = [];

	/** The script now, as the GET request gives it. */
	latest = async (): Promise<Response> => {
		const next = this.nextLatest.shift();
		if (next === 'network') throw new TypeError('Failed to fetch');
		if (next === 'nonsense') return Response.json({ doc: { type: 'nonsense' }, version: 'x' });
		if (next === 'not-a-script')
			return Response.json({ doc: { type: 'doc', content: [] }, version: this.steps.length });
		if (typeof next === 'number') return new Response('', { status: next });
		return Response.json({ doc: this.doc.toJSON(), version: this.steps.length });
	};

	/** Sends a save to `handle`, which a test can replace. */
	send = (save: SaveRequest, signal: AbortSignal): Promise<Response> => {
		this.saves.push(save);
		return this.handle(save, signal);
	};

	handle = async (save: SaveRequest, signal: AbortSignal): Promise<Response> => {
		const next = this.next.shift();
		if (next === 'network') throw new TypeError('Failed to fetch');
		if (next === 'hang')
			return new Promise((_, reject) =>
				signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError')))
			);
		if (typeof next === 'number') return new Response('', { status: next });
		const version = this.steps.length;
		if (save.version > version || (save.version < this.folded && save.version < version))
			return Response.json({ result: 'gone' });
		if (save.version < version) {
			const since = this.steps.slice(save.version);
			return Response.json({
				result: 'behind',
				version,
				steps: since.map((s) => s.step),
				clientIDs: since.map((s) => s.clientID)
			});
		}
		if (save.snapshot) this.snapshots.push({ version, text: this.text, lost: save.snapshot.lost });
		for (const json of save.steps) {
			this.doc = Step.fromJSON(schema, json).apply(this.doc).doc!;
			this.steps.push({ step: json, clientID: save.clientID });
		}
		return Response.json({ result: 'saved', version: this.steps.length });
	};

	/** Another editor's typing, saved straight to the server. */
	typeElsewhere(text: string) {
		const state = EditorState.create({ doc: this.doc });
		const tr = state.tr.insertText(text, this.doc.child(0).nodeSize - 1);
		for (const step of tr.steps) this.steps.push({ step: step.toJSON(), clientID: 'other' });
		this.doc = tr.doc;
	}

	/** Another editor's change, made with a transaction on the script now, saved straight away. */
	changeElsewhere(change: (tr: Transaction) => void) {
		const tr = EditorState.create({ doc: this.doc }).tr;
		change(tr);
		for (const step of tr.steps) this.steps.push({ step: step.toJSON(), clientID: 'other' });
		this.doc = tr.doc;
	}

	/** Another editor adds a line and removes the first, with whatever was typed into it. */
	removeFirstLineElsewhere() {
		this.changeElsewhere((tr) => {
			tr.insert(tr.doc.content.size, schema.nodes.element!.create(null, schema.text('Second')));
			tr.delete(0, tr.doc.child(0).nodeSize);
		});
	}

	get text() {
		return this.doc.textContent;
	}
}

/** An editor at the server's version, with saving, and what it was told. */
function setUp(
	options: {
		kept?: boolean;
		keepWorks?: boolean;
		online?: boolean;
		keepTakes?: number;
		merged?: { lost: string[] };
		saved?: number;
		/** Another editor's server, to share. */
		server?: FakeServer;
		/** A device copy to rebuild the editor from, as the page does when it opens. */
		from?: Unsent;
	} = {}
) {
	const server = options.server ?? new FakeServer();
	const { from } = options;
	const start = from ? schema.nodeFromJSON(JSON.parse(from.doc)) : server.doc;
	let state = EditorState.create({
		doc: start,
		plugins: [collab({ version: from?.version ?? server.steps.length, clientID: 'me' })]
	});
	if (from) {
		const tr = state.tr;
		for (const json of from.steps) tr.step(Step.fromJSON(schema, json));
		state = state.apply(tr);
	}
	const editor = {
		get state() {
			return state;
		},
		dispatch(tr: Parameters<EditorState['apply']>[0]) {
			state = state.apply(tr);
		}
	};
	const statuses: { status: SaveStatus; kept: boolean }[] = [];
	const device: (Unsent | null)[] = [];
	const lost: string[][] = [];
	const saver = new Saver({
		editor,
		clientID: 'me',
		base: { doc: start, version: from?.version ?? server.steps.length },
		send: server.send,
		fetchLatest: () => server.latest(),
		keep: async (unsent) => {
			// Keeping takes a while, if asked; forgetting is quick, so a forget could overtake a keep.
			if (unsent && options.keepTakes)
				await new Promise((done) => setTimeout(done, options.keepTakes));
			device.push(unsent);
			return options.keepWorks ?? true;
		},
		onstatus: (status, kept) => statuses.push({ status, kept }),
		online: () => options.online ?? true,
		kept: options.kept ?? from !== undefined,
		merged: options.merged ?? from?.merged,
		saved: options.saved ?? from?.saved,
		onlost: (pieces) => lost.push(pieces)
	});
	/** Types at the end of the first line, as the writer would. */
	const type = (text: string) => {
		editor.dispatch(state.tr.insertText(text, state.doc.child(0).nodeSize - 1));
		saver.changed();
	};
	const last = () => statuses.at(-1);
	return { server, editor, saver, type, statuses, device, last, lost };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('autosave', () => {
	it('saves about a second after typing pauses, not while typing', async () => {
		const { server, saver, type, last } = setUp();
		type('INT');
		expect(last()?.status).toBe('saving');
		expect(saver.unsaved).toBe(true);
		await vi.advanceTimersByTimeAsync(900);
		type('.');
		await vi.advanceTimersByTimeAsync(900);
		expect(server.saves).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(100);
		expect(server.saves).toHaveLength(1);
		expect(server.text).toBe('INT.');
		expect(last()).toEqual({ status: 'saved', kept: false });
		expect(saver.unsaved).toBe(false);
	});

	it('sends what was typed while saving once typing pauses again', async () => {
		const { server, type, last } = setUp();
		server.next = ['hang'];
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		// The first save is on its way (held) when more is typed.
		type('B');
		expect(server.saves).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(10_000);
		// The held save timed out and was retried with the latest typing.
		await vi.advanceTimersByTimeAsync(BACKOFF[0]);
		expect(server.text).toBe('AB');
		expect(last()?.status).toBe('saved');
	});

	it('waits for typing to pause again before sending what was typed during a save', async () => {
		const { server, type, saver } = setUp();
		let answer!: () => void;
		const handle = server.handle;
		server.handle = (save, signal) =>
			new Promise((resolve) => (answer = () => resolve(handle(save, signal))));
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		server.handle = handle;
		type('B');
		await vi.advanceTimersByTimeAsync(500);
		answer();
		await vi.advanceTimersByTimeAsync(0);
		expect(server.saves).toHaveLength(1);
		expect(saver.status).toBe('saving');
		await vi.advanceTimersByTimeAsync(500);
		expect(server.saves).toHaveLength(2);
		expect(server.text).toBe('AB');
		expect(saver.status).toBe('saved');
	});

	it('sends at most MAX_STEPS changes a save, then the rest', async () => {
		const { server, type, saver } = setUp();
		type('x'.repeat(10));
		for (let i = 1; i < MAX_STEPS + 5; i++) type('y');
		await saver.flush();
		expect(server.saves.map((save) => save.steps.length)).toEqual([MAX_STEPS, 5 - 1 + 1]);
		expect(server.text).toHaveLength(10 + MAX_STEPS + 4);
	});

	it('builds on changes another editor saved first, then sends its own', async () => {
		const { server, type, saver, editor } = setUp();
		server.typeElsewhere('INT. ');
		type('BAR');
		expect(await saver.flush()).toBe(true);
		expect(server.text).toBe('INT. BAR');
		expect(editor.state.doc.eq(server.doc)).toBe(true);
	});

	it('knows its own changes if the answer to a save was lost', async () => {
		const { server, type, saver, editor } = setUp();
		type('A');
		// The server keeps the save, but the answer never arrives.
		const handle = server.handle;
		server.handle = async (save, signal) => {
			await handle(save, signal);
			throw new TypeError('Failed to fetch');
		};
		await vi.advanceTimersByTimeAsync(1000);
		server.handle = handle;
		expect(await saver.flush()).toBe(true);
		expect(server.text).toBe('A');
		expect(editor.state.doc.textContent).toBe('A');
	});

	it('doesn’t touch the device when there’s nothing to save or forget', async () => {
		const { saver, device } = setUp();
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(saver.status).toBe('saved');
		expect(device).toEqual([]);
	});

	it('says so as soon as it’s saved, and nothing’s left to save', async () => {
		const { saver } = setUp();
		expect(await saver.flush()).toBe(true);
	});
});

describe('when saving fails', () => {
	it('gives each save a time limit, then retries with a growing wait', async () => {
		const { server, type, last, device } = setUp();
		server.next = ['hang', 'hang', 'hang'];
		type('A');
		await vi.advanceTimersByTimeAsync(1000 + 10_000);
		expect(last()).toEqual({ status: 'retrying', kept: true });
		expect(device.at(-1)).toMatchObject({ version: 0, clientID: 'me', steps: [expect.anything()] });
		// Retried after 1 s, timing out again, then 2 s.
		await vi.advanceTimersByTimeAsync(BACKOFF[0] + 10_000);
		expect(server.saves).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(BACKOFF[1] - 1);
		expect(server.saves).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(1 + 10_000);
		expect(server.saves).toHaveLength(3);
		await vi.advanceTimersByTimeAsync(BACKOFF[2]);
		expect(server.text).toBe('A');
		expect(last()).toEqual({ status: 'saved', kept: false });
		// Saved: the device copy is forgotten.
		expect(device.at(-1)).toBeNull();
	});

	it('never says “Saved” until the server confirms it', async () => {
		const { server, type, statuses } = setUp();
		server.next = [500, 503, 'network'];
		type('A');
		await vi.advanceTimersByTimeAsync(60_000);
		const seen = statuses.map((s) => s.status);
		expect(seen.indexOf('saved')).toBe(seen.length - 1);
		expect(server.saves).toHaveLength(4);
	});

	it('waits for the longest wait at most', async () => {
		const { server, type } = setUp();
		server.next = Array(BACKOFF.length + 2).fill(500);
		type('A');
		await vi.advanceTimersByTimeAsync(1000 + BACKOFF.reduce((a, b) => a + b, 0) + 30_000);
		expect(server.saves).toHaveLength(BACKOFF.length + 2);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(server.text).toBe('A');
	});

	it('is offline when the network is down, and keeps the changes on the device', async () => {
		const { server, type, last, saver, device } = setUp({ online: false });
		server.next = ['network', 'network'];
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		expect(last()).toEqual({ status: 'offline', kept: true });
		// More typing while offline is kept on the device too. The network is tried again only when
		// the wait is up, with everything typed so far.
		type('B');
		await vi.advanceTimersByTimeAsync(999);
		expect(server.saves).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(server.saves.map((save) => save.steps.length)).toEqual([1, 2]);
		expect(device.at(-1)).toMatchObject({ steps: [expect.anything(), expect.anything()] });
		// The network's back.
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(server.text).toBe('AB');
		expect(last()?.status).toBe('saved');
	});

	it('keeps the script as last saved as text, made again only once the server has more', async () => {
		const { server, type, saver, device } = setUp({ online: false });
		const made = vi.spyOn(server.doc, 'toJSON');
		server.next = ['network'];
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		type('B');
		type('C');
		await vi.advanceTimersByTimeAsync(0);
		// Kept three times, the script made into text once (typing benchmark, story 2.6).
		expect(device).toHaveLength(3);
		expect(made).toHaveBeenCalledTimes(1);
		expect(device.map((copy) => copy?.doc)).toEqual(
			Array(3).fill(JSON.stringify(emptyDoc(feature).toJSON()))
		);
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(server.text).toBe('ABC');
		server.next = ['network'];
		type('D');
		await vi.advanceTimersByTimeAsync(1000);
		expect(device.at(-1)).toMatchObject({ doc: JSON.stringify(server.doc.toJSON()), version: 3 });
	});

	it('asks the browser whether it’s online, unless told', async () => {
		vi.stubGlobal('navigator', { onLine: false });
		try {
			const server = new FakeServer();
			let state = EditorState.create({ doc: server.doc, plugins: [collab({ clientID: 'me' })] });
			const statuses: SaveStatus[] = [];
			const saver = new Saver({
				editor: {
					get state() {
						return state;
					},
					dispatch: (tr) => (state = state.apply(tr))
				},
				clientID: 'me',
				base: { doc: server.doc, version: 0 },
				send: server.send,
				fetchLatest: server.latest,
				keep: async () => true,
				onstatus: (status) => statuses.push(status)
			});
			server.next = ['network'];
			state = state.apply(state.tr.insertText('A', 1));
			expect(await saver.flush()).toBe(false);
			expect(statuses.at(-1)).toBe('offline');
			saver.destroy();
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('says when the device couldn’t keep the changes either', async () => {
		const { server, type, last } = setUp({ online: false, keepWorks: false });
		server.next = ['network'];
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		expect(last()).toEqual({ status: 'offline', kept: false });
	});

	it('waits for the writer to sign in again, keeping the changes on the device', async () => {
		const { server, type, last, saver, device } = setUp();
		server.next = [401];
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		expect(last()).toEqual({ status: 'signed-out', kept: true });
		type('B');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(server.saves).toHaveLength(1);
		expect(device.at(-1)).toMatchObject({ steps: [expect.anything(), expect.anything()] });
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(server.text).toBe('AB');
	});

	it('sends and keeps nothing more once off the project, leaving its copy for the list (T14)', async () => {
		const { server, type, last, saver, device } = setUp();
		server.next = [500, 404];
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		expect(device.at(-1)).not.toBeNull();
		await vi.advanceTimersByTimeAsync(BACKOFF[0]);
		// "Not found" is also what a project in Recently deleted answers, which its owner can still
		// restore, so the copy stays (code review). The project list forgets it if the writer is no
		// longer on the project.
		expect(last()).toEqual({ status: 'no-access', kept: true });
		const kept = device.length;
		expect(device.at(-1)).toMatchObject({ steps: [expect.anything()] });
		type('B');
		saver.retry();
		expect(await saver.flush()).toBe(false);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(server.saves).toHaveLength(2);
		expect(device).toHaveLength(kept);
	});

	it('is stuck, keeping the changes, if the server can’t take them', async () => {
		const { server, type, last, saver } = setUp();
		server.next = [400];
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		expect(last()).toEqual({ status: 'stuck', kept: true });
		await vi.advanceTimersByTimeAsync(60_000);
		expect(server.saves).toHaveLength(1);
		// Asked again, the server says it no longer keeps the version this was built on.
		server.handle = async () => Response.json({ result: 'gone' });
		expect(await saver.flush()).toBe(false);
		expect(last()).toEqual({ status: 'stuck', kept: true });
	});

	it('tries again once the writer changes the script while stuck, as a change may fix it', async () => {
		const { server, type, last, device } = setUp();
		// Too long a script, say: the server refuses it until some is deleted.
		server.next = [400];
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		expect(last()).toEqual({ status: 'stuck', kept: true });
		type('B');
		// Kept at once, as while saving is held up, and sent after the usual pause.
		expect(device.at(-1)).toMatchObject({ steps: [expect.anything(), expect.anything()] });
		await vi.advanceTimersByTimeAsync(999);
		expect(server.saves).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(server.text).toBe('AB');
		expect(last()?.status).toBe('saved');
	});

	it('is stuck if the server’s answer can’t be built on', async () => {
		const { server, type, last, saver, editor } = setUp();
		server.handle = async () =>
			Response.json({
				result: 'behind',
				version: 1,
				steps: [{ stepType: 'teleport' }],
				clientIDs: ['x']
			});
		type('A');
		expect(await saver.flush()).toBe(false);
		expect(last()).toEqual({ status: 'stuck', kept: true });
		expect(editor.state.doc.textContent).toBe('A');
		// A step that reads but doesn't apply to the script.
		server.handle = async () =>
			Response.json({
				result: 'behind',
				version: 1,
				steps: [{ stepType: 'replace', from: 50, to: 60 }],
				clientIDs: ['x']
			});
		expect(await saver.flush()).toBe(false);
		expect(last()?.status).toBe('stuck');
		// A step that reads, but would put a line inside a line.
		server.handle = async () =>
			Response.json({
				result: 'behind',
				version: 1,
				steps: [{ stepType: 'replace', from: 1, to: 1, slice: { content: [{ type: 'element' }] } }],
				clientIDs: ['x']
			});
		expect(await saver.flush()).toBe(false);
		expect(last()?.status).toBe('stuck');
		expect(editor.state.doc.textContent).toBe('A');
	});

	it('forgets a copy restored from the device once it’s sent', async () => {
		const { saver, type, device } = setUp({ kept: true });
		type('A');
		await saver.flush();
		expect(device.at(-1)).toBeNull();
	});

	it('tells a flush that failed, and keeps retrying', async () => {
		const { server, type, saver } = setUp();
		server.next = [500];
		type('A');
		expect(await saver.flush()).toBe(false);
		await vi.advanceTimersByTimeAsync(BACKOFF[0]);
		expect(server.text).toBe('A');
	});

	it('stops when the editor goes, leaving unsent changes on the device', async () => {
		const { server, type, saver } = setUp();
		server.next = [500];
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		saver.destroy();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(server.saves).toHaveLength(1);
		type('B');
		saver.retry();
		expect(await saver.flush()).toBe(false);
		expect(server.saves).toHaveLength(1);
	});

	it('stops reading an answer that arrives after the editor went', async () => {
		const { server, type, saver, last } = setUp();
		let answer!: () => void;
		const handle = server.handle;
		server.handle = (save, signal) =>
			new Promise((resolve) => (answer = () => resolve(handle(save, signal))));
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		saver.destroy();
		answer();
		await vi.advanceTimersByTimeAsync(0);
		expect(last()?.status).toBe('saving');
	});

	it('keeps unsent changes on the device when asked, as the page is hidden', async () => {
		const { type, saver, device, last } = setUp();
		await saver.keepOnDevice();
		expect(device).toEqual([]);
		type('A');
		await saver.keepOnDevice();
		expect(device.at(-1)).toMatchObject({ steps: [expect.anything()] });
		expect(last()).toEqual({ status: 'saving', kept: true });
	});

	it('keeps what was unsent when it found it was off the project, and nothing more (T14)', async () => {
		const { server, type, saver, device } = setUp();
		server.next = [404];
		type('A');
		await saver.flush();
		type('B');
		await saver.keepOnDevice();
		expect(device).toHaveLength(1);
		expect(device[0]).toMatchObject({ steps: [expect.anything()] });
	});

	it('keeps each change on the device at once while held up, one write at a time', async () => {
		const { server, type, device, saver } = setUp({ keepTakes: 50 });
		server.next = [401];
		type('A');
		await vi.advanceTimersByTimeAsync(1000 + 50);
		expect(device).toHaveLength(1);
		// Three changes while the first of their writes is still going: one more write keeps them.
		type('B');
		type('C');
		type('D');
		await vi.advanceTimersByTimeAsync(49);
		expect(device).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(device).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(50);
		expect(device).toHaveLength(3);
		expect(device.at(-1)?.steps).toHaveLength(4);
		await vi.advanceTimersByTimeAsync(1000);
		expect(device).toHaveLength(3);
		// Signed in again while a write is going, with another waiting: both are kept before they're
		// sent (story 2.7), and the copy is forgotten once they're saved.
		type('E');
		type('F');
		saver.retry();
		await vi.advanceTimersByTimeAsync(99);
		expect(server.saves).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(101);
		expect(server.text).toBe('ABCDEF');
		expect(device.at(-1)).toBeNull();
		expect(device.map((copy) => copy?.steps.length ?? null)).toEqual([1, 2, 4, 5, 6, null]);
	});

	it('ignores a change that leaves nothing to send, such as another editor’s', async () => {
		const { saver, last, server } = setUp();
		saver.changed();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(last()).toBeUndefined();
		expect(server.saves).toEqual([]);
	});

	it('keeps where the cursor was with the device copy', async () => {
		const { server, type, editor, device, saver } = setUp();
		server.next = [401];
		type('ABC');
		await vi.advanceTimersByTimeAsync(1000);
		expect(device.at(-1)?.selection).toEqual({ anchor: 4, head: 4 });
		// Moved since, and the page is hidden: kept again, with the cursor where it is now.
		editor.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 2)));
		await saver.keepOnDevice();
		expect(device.at(-1)?.selection).toEqual({ anchor: 2, head: 2 });
	});
});

describe('keeping every change on the device (story 2.7)', () => {
	it('keeps each change before it’s sent, and forgets it once saved', async () => {
		const { server, type, device } = setUp();
		type('A');
		await vi.advanceTimersByTimeAsync(0);
		expect(device).toHaveLength(1);
		expect(device[0]).toMatchObject({ steps: [expect.anything()], version: 0, clientID: 'me' });
		expect(server.saves).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(1000);
		expect(server.text).toBe('A');
		expect(device.at(-1)).toBeNull();
	});

	it('sends a change only once it’s kept', async () => {
		const { server, type } = setUp({ keepTakes: 1500 });
		type('A');
		await vi.advanceTimersByTimeAsync(1499);
		expect(server.saves).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(1);
		expect(server.text).toBe('A');
	});

	it('keeps building on the base it made while the writer paused, with its own saved changes', async () => {
		const { server, type, device } = setUp();
		const made = vi.spyOn(JSON, 'stringify');
		const handle = server.handle;
		server.handle = async (save, signal) => {
			await new Promise((done) => setTimeout(done, 100));
			return handle(save, signal);
		};
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		// Typed while A is on its way, and after it's saved, with no pause yet.
		type('B');
		await vi.advanceTimersByTimeAsync(100);
		expect(server.text).toBe('A');
		type('C');
		await vi.advanceTimersByTimeAsync(0);
		expect(device.at(-1)).toMatchObject({ version: 0 });
		expect(device.at(-1)?.steps).toHaveLength(3);
		// The script was made into text once, for the first change, not again for each save.
		expect(
			made.mock.calls.filter(([value]) => (value as { type?: string })?.type === 'doc')
		).toHaveLength(1);
		made.mockRestore();

		// The tab crashes. Reopened from its copy, the server knows A as this editor's own, so it's
		// not saved twice.
		const copy = device.at(-1)!;
		server.handle = handle;
		const reopened = setUp({ server, from: copy });
		await reopened.saver.flush();
		expect(server.text).toBe('ABC');
		expect(reopened.lost).toEqual([]);
		expect(server.snapshots).toEqual([]);
	});

	it('says it’s saving, not saved, while it sends what it was reopened with', async () => {
		// Found by repeating the e2e test: reopened from the device, "Saved" showed until the first
		// send was answered.
		const { server, type, device } = setUp();
		server.handle = () => new Promise(() => {});
		type('A');
		await vi.advanceTimersByTimeAsync(0);
		const reopened = setUp({ server, from: device.at(-1)! });
		reopened.saver.retry();
		expect(reopened.last()?.status).toBe('saving');
		expect(reopened.saver.status).toBe('saving');
	});

	it('doesn’t send its saved changes again when it reopens after the server has folded them away', async () => {
		// Code review: they were in the copy the server sent back, and sent again as unsent.
		const { server, type, device } = setUp();
		const handle = server.handle;
		server.handle = async (save, signal) => {
			await new Promise((done) => setTimeout(done, 100));
			return handle(save, signal);
		};
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		type('B');
		await vi.advanceTimersByTimeAsync(100);
		type('C');
		await vi.advanceTimersByTimeAsync(0);
		const copy = device.at(-1)!;
		expect(copy).toMatchObject({ version: 0, saved: 1 });
		server.handle = handle;
		// Another device writes, and the server folds away its changes before this one reopens.
		server.changeElsewhere((tr) => tr.insertText('Z', 1));
		server.folded = server.steps.length;
		const reopened = setUp({ server, from: copy });
		// Kept again before it's sent: still knowing the first is saved.
		reopened.type('D');
		await vi.advanceTimersByTimeAsync(0);
		expect(reopened.device.at(-1)).toMatchObject({ version: 0, saved: 1 });
		await reopened.saver.flush();
		expect(server.text).toBe('ZABCD');
	});

	it('makes the base again once everything is saved, while the writer pauses', async () => {
		const { server, type, device } = setUp();
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		expect(server.text).toBe('A');
		const made = vi.spyOn(JSON, 'stringify');
		type('B');
		await vi.advanceTimersByTimeAsync(0);
		expect(made).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'doc' }));
		made.mockRestore();
		expect(device.at(-1)).toMatchObject({ version: 1 });
		expect(device.at(-1)?.steps).toHaveLength(1);
	});

	it('makes the base again at once after anyone else’s changes, which it mustn’t send as its own', async () => {
		const { server, type, device } = setUp();
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		server.typeElsewhere('!');
		// Told of "!", it catches up, and the save after that fails.
		const handle = server.handle;
		let calls = 0;
		server.handle = async (save, signal) => {
			if (++calls === 2) throw new TypeError('Failed to fetch');
			return handle(save, signal);
		};
		type('B');
		await vi.advanceTimersByTimeAsync(1000);
		server.handle = handle;
		// The copy builds on "!", not on the base before it with "!" as this editor's.
		const copy = device.at(-1)!;
		expect(copy.version).toBe(2);
		expect(copy.steps).toHaveLength(1);
		const reopened = setUp({ server, from: copy });
		await reopened.saver.flush();
		expect(server.text).toBe('A!B');
	});

	it('makes the base again once its own saved changes since have grown long', async () => {
		const { server, type, device } = setUp();
		const handle = server.handle;
		// Every save's answer takes a while, so the writer never pauses with all saved.
		server.handle = async (save, signal) => {
			await new Promise((done) => setTimeout(done, 500));
			return handle(save, signal);
		};
		for (let i = 0; i <= SINCE_MAX; i++) {
			type('x');
			await vi.advanceTimersByTimeAsync(1000);
			type('y');
			await vi.advanceTimersByTimeAsync(500);
		}
		type('z');
		await vi.advanceTimersByTimeAsync(0);
		const copy = device.at(-1)!;
		expect(copy.version).toBeGreaterThan(0);
		expect(copy.steps.length).toBeLessThanOrEqual(SINCE_MAX + 3);
		server.handle = handle;
		const reopened = setUp({ server, from: copy });
		await reopened.saver.flush();
		expect(server.text).toBe('xy'.repeat(SINCE_MAX + 1) + 'z');
	});

	it('sends nothing if the editor goes while its change is still being kept', async () => {
		const { server, type, saver } = setUp({ keepTakes: 1500 });
		type('A');
		await vi.advanceTimersByTimeAsync(1200);
		saver.destroy();
		await vi.advanceTimersByTimeAsync(1000);
		expect(server.saves).toEqual([]);
	});

	it('still saves when the device can’t keep anything', async () => {
		const { server, type, last } = setUp({ keepWorks: false });
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		expect(server.text).toBe('A');
		expect(last()).toEqual({ status: 'saved', kept: false });
	});
});

describe('merging (story 2.7)', () => {
	it('builds on another editor’s changes with no snapshot while all was saving as usual', async () => {
		const { server, type, lost } = setUp();
		server.typeElsewhere('Hi');
		type('!');
		await vi.advanceTimersByTimeAsync(1000);
		expect(server.text).toBe('Hi!');
		expect(server.saves.map((save) => save.snapshot)).toEqual([undefined, undefined]);
		expect(server.snapshots).toEqual([]);
		expect(lost).toEqual([]);
	});

	it('saves a snapshot of the server’s copy before merging changes held up offline', async () => {
		const { server, type, saver, lost, last } = setUp({ online: false });
		server.next = ['network'];
		type('Mine');
		await vi.advanceTimersByTimeAsync(1000);
		expect(last()?.status).toBe('offline');
		server.typeElsewhere('Theirs ');
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(server.text).toBe('Theirs Mine');
		expect(server.snapshots).toEqual([{ version: 1, text: 'Theirs ', lost: [] }]);
		// Merged with nothing lost: nothing to show the writer.
		expect(lost).toEqual([]);
		expect(last()?.status).toBe('saved');
		// The next merge, with nothing held up, saves none.
		server.typeElsewhere('.');
		type('?');
		await vi.advanceTimersByTimeAsync(1000);
		expect(server.snapshots).toHaveLength(1);
	});

	it('lists what a merge lost once its snapshot is saved', async () => {
		const { server, type, saver, lost, device } = setUp();
		type('Hello');
		await vi.advanceTimersByTimeAsync(1000);
		server.next = ['network'];
		type(' world');
		await vi.advanceTimersByTimeAsync(1000);
		server.removeFirstLineElsewhere();
		// The save after merging fails: the merge waits, kept on the device.
		const handle = server.handle;
		server.handle = async (save, signal) => {
			if (save.snapshot && server.snapshots.length === 0 && !failed) {
				failed = true;
				throw new TypeError('Failed to fetch');
			}
			return handle(save, signal);
		};
		let failed = false;
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(server.text).toBe('Second');
		expect(lost).toEqual([]);
		expect(device.at(-1)).toMatchObject({ merged: { lost: [' world'] } });
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(server.snapshots).toEqual([{ version: 3, text: 'Second', lost: [' world'] }]);
		expect(lost).toEqual([[' world']]);
	});

	it('lists what was lost even in a merge of changes that weren’t held up', async () => {
		const { server, type, lost } = setUp();
		type('Hello');
		await vi.advanceTimersByTimeAsync(1000);
		type(' world');
		server.removeFirstLineElsewhere();
		await vi.advanceTimersByTimeAsync(1000);
		expect(server.snapshots).toEqual([{ version: 3, text: 'Second', lost: [' world'] }]);
		expect(lost).toEqual([[' world']]);
	});

	it('adds what a second merge loses to the first, saving one snapshot', async () => {
		const { server, type, saver, lost } = setUp();
		type('One');
		await vi.advanceTimersByTimeAsync(1000);
		server.changeElsewhere((tr) =>
			tr.insert(tr.doc.content.size, schema.nodes.element!.create(null, schema.text('Two')))
		);
		server.next = ['network'];
		type('!');
		await vi.advanceTimersByTimeAsync(1000);
		// Merging, the first line goes; then, before the save after it lands, it goes again.
		server.removeFirstLineElsewhere();
		const handle = server.handle;
		let sneaked = false;
		server.handle = async (save, signal) => {
			if (save.snapshot && !sneaked) {
				sneaked = true;
				server.changeElsewhere((tr) => tr.insertText('?', 1));
			}
			return handle(save, signal);
		};
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(server.snapshots).toHaveLength(1);
		expect(lost).toEqual([['!']]);
	});

	it('saves a merge’s snapshot before saying all is saved, even for a page that doesn’t list it', async () => {
		const server = new FakeServer();
		let state = EditorState.create({ doc: server.doc, plugins: [collab({ clientID: 'me' })] });
		const saver = new Saver({
			editor: { state, dispatch: (tr) => (state = state.apply(tr)) },
			clientID: 'me',
			base: { doc: server.doc, version: 0 },
			send: server.send,
			fetchLatest: server.latest,
			keep: async () => true,
			onstatus: () => {},
			kept: true,
			merged: { lost: ['gone'] }
		});
		expect(saver.unsaved).toBe(true);
		expect(await saver.flush()).toBe(true);
		expect(saver.unsaved).toBe(false);
		expect(server.snapshots).toEqual([{ version: 0, text: '', lost: ['gone'] }]);
	});

	it('sends no more lost text than a save may carry', async () => {
		const many = Array.from({ length: MAX_STEPS + 500 }, (_, i) => `piece ${i}`);
		const { server, type } = setUp({ kept: true, merged: { lost: many } });
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		expect(server.saves[0]?.snapshot?.lost).toHaveLength(MAX_STEPS);
		expect(server.text).toBe('A');
	});

	it('forgets the merge on the device once its snapshot is saved, though more is to come', async () => {
		// Code review: a crash then saved the snapshot again, and listed the lost text twice.
		const { server, type, device, lost } = setUp({ kept: true, merged: { lost: ['gone'] } });
		const handle = server.handle;
		server.handle = async (save, signal) => {
			await new Promise((done) => setTimeout(done, 100));
			return handle(save, signal);
		};
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		// A and the snapshot are on their way; B is typed meanwhile, and kept with the merge.
		type('B');
		await vi.advanceTimersByTimeAsync(0);
		expect(device.at(-1)?.merged).toEqual({ lost: ['gone'] });
		await vi.advanceTimersByTimeAsync(100);
		expect(server.snapshots).toHaveLength(1);
		expect(lost).toEqual([['gone']]);
		// B waits for typing to pause; the copy has it, after A (saved), without the merge.
		expect(server.text).toBe('A');
		expect(device.at(-1)).toMatchObject({
			saved: 1,
			steps: [expect.anything(), expect.anything()]
		});
		expect(device.at(-1)?.merged).toBeUndefined();
	});

	it('sends a merge kept on the device with its snapshot, and lists what it lost', async () => {
		const { server, type, lost } = setUp({ kept: true, merged: { lost: ['gone'] } });
		type('A');
		await vi.advanceTimersByTimeAsync(1000);
		expect(server.saves[0]?.snapshot).toEqual({ lost: ['gone'] });
		expect(lost).toEqual([['gone']]);
	});
});

describe('catching up after a long time offline (story 2.7)', () => {
	/** Saved "Hello", then held up with more typed while the server moved on and folded. */
	async function longOffline(more = ' world') {
		const setup = setUp();
		const { server, type } = setup;
		type('Hello');
		await vi.advanceTimersByTimeAsync(1000);
		server.next = ['network'];
		type(more);
		await vi.advanceTimersByTimeAsync(1000);
		server.changeElsewhere((tr) => tr.insertText('Well, ', 1));
		server.folded = server.steps.length;
		return setup;
	}

	it('builds on the server’s copy as it is now, when the changes in between are gone', async () => {
		const { server, saver, lost, last } = await longOffline();
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(server.text).toBe('Well, Hello world');
		// Sent built on the server's version, though the editor itself counted fewer changes.
		expect(server.saves.at(-1)).toMatchObject({ version: 2, snapshot: { lost: [] } });
		expect(server.snapshots).toEqual([{ version: 2, text: 'Well, Hello', lost: [] }]);
		expect(lost).toEqual([]);
		expect(last()?.status).toBe('saved');
	});

	it('lists what it lost', async () => {
		const { server, saver, lost } = await longOffline();
		server.changeElsewhere((tr) =>
			tr.insert(tr.doc.content.size, schema.nodes.element!.create(null, schema.text('Keep')))
		);
		server.removeFirstLineElsewhere();
		server.folded = server.steps.length;
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		// Its line is gone, and a line added: the elements between are replaced.
		expect(server.text).toBe('KeepSecond');
		expect(lost).toEqual([[' world']]);
	});

	it('stops if the editor goes while it fetches the server’s copy', async () => {
		const { server, saver } = await longOffline();
		let answer!: () => void;
		const latest = server.latest;
		server.latest = () =>
			new Promise<Response>((resolve) => (answer = () => void latest().then(resolve)));
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		const saves = server.saves.length;
		saver.destroy();
		answer();
		await vi.advanceTimersByTimeAsync(1000);
		expect(server.saves).toHaveLength(saves);
		expect(server.text).toBe('Well, Hello');
	});

	it('waits for the network to fetch the server’s copy', async () => {
		const { server, saver, last } = await longOffline();
		server.nextLatest = ['network'];
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(last()?.status).toBe('retrying');
		await vi.advanceTimersByTimeAsync(BACKOFF[1]);
		expect(server.text).toBe('Well, Hello world');
	});

	it('is off the project if fetching says so', async () => {
		const { server, saver, last } = await longOffline();
		server.nextLatest = [404];
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(last()?.status).toBe('no-access');
	});

	it('is stuck if the server’s copy can’t be read', async () => {
		const { server, saver, last } = await longOffline();
		server.nextLatest = ['nonsense'];
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(last()?.status).toBe('stuck');
	});

	it('is stuck if the server’s copy isn’t a script', async () => {
		const { server, saver, last } = await longOffline();
		server.nextLatest = ['not-a-script'];
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(last()?.status).toBe('stuck');
		expect(server.text).toBe('Well, Hello');
	});

	it('catches up to save the snapshot of a merge that lost every change', async () => {
		const { server, saver, lost } = setUp({ kept: true, merged: { lost: ['gone'] } });
		server.changeElsewhere((tr) => tr.insert(1, schema.text('Elsewhere')));
		server.folded = server.steps.length;
		expect(await saver.flush()).toBe(true);
		expect(server.snapshots).toEqual([{ version: 1, text: 'Elsewhere', lost: ['gone'] }]);
		expect(lost).toEqual([['gone']]);
	});

	it('is stuck if the server says it’s gone even after catching up', async () => {
		const { server, saver, last } = await longOffline();
		const handle = server.handle;
		server.handle = async (save, signal) =>
			save.version === 0 ? handle(save, signal) : Response.json({ result: 'gone' });
		saver.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(last()?.status).toBe('stuck');
		expect(server.saves.length).toBeLessThan(10);
	});
});

describe('the save status', () => {
	it('reads calmly while all is well, and warns while changes aren’t safe', () => {
		expect(statusText('saved', false)).toEqual({ text: 'Saved', warn: false });
		expect(statusText('saving', false)).toEqual({ text: 'Saving…', warn: false });
		expect(statusText('offline', true)).toEqual({
			text: 'Offline – saved on this device',
			warn: false
		});
		expect(statusText('offline', false)).toEqual({ text: 'Offline – not saved', warn: true });
		expect(statusText('retrying', true)).toEqual({
			text: 'Couldn’t save – trying again',
			warn: true
		});
		expect(statusText('signed-out', true)).toEqual({
			text: 'Signed out – saved on this device',
			warn: true
		});
		expect(statusText('no-access', false)).toEqual({ text: 'Not saved – no access', warn: true });
		expect(statusText('stuck', true)).toEqual({
			text: 'Couldn’t save – saved on this device',
			warn: true
		});
	});
});

describe('sending a save', () => {
	const save = (size: number) => ({ version: 3, clientID: 'me', steps: ['x'.repeat(size)] });
	const signal = new AbortController().signal;

	it('asks a small save sent while the page is hidden to finish even if it closes', () => {
		const request = saveRequest(save(10), signal, true);
		expect(request).toMatchObject({ method: 'POST', keepalive: true, signal });
		expect(JSON.parse(request.body as string)).toEqual(save(10));
		expect(saveRequest(save(10), signal, false).keepalive).toBe(false);
	});

	it('sends a larger one as usual, which browsers would refuse to keep alive', () => {
		expect(saveRequest(save(KEEPALIVE_LIMIT), signal, true).keepalive).toBe(false);
		// Measured in bytes: a letter outside ASCII takes more than one.
		const wide = KEEPALIVE_LIMIT / 2;
		expect(saveRequest({ ...save(0), steps: ['é'.repeat(wide)] }, signal, true).keepalive).toBe(
			false
		);
	});
});

describe('announcement: what screen readers are told as the status changes', () => {
	const at = (status: SaveStatus, kept = false) => ({ status, kept });
	const LOST = 'Merged – 1 piece of your text couldn’t be kept';

	it('tells of a problem once, not each retry, and nothing of ordinary saving', () => {
		expect(announcement(at('saving'), at('retrying'), '', undefined)).toEqual({
			said: 'Couldn’t save – trying again',
			lostTold: false
		});
		expect(
			announcement(at('retrying'), at('retrying'), 'Couldn’t save – trying again', undefined).said
		).toBe('Couldn’t save – trying again');
		expect(announcement(at('saved'), at('saving'), '', undefined).said).toBe('');
		expect(announcement(at('saving'), at('saved'), '', undefined).said).toBe('');
	});

	it('tells that all is saved again after a problem', () => {
		expect(
			announcement(at('retrying'), at('saved'), 'Couldn’t save – trying again', undefined).said
		).toBe('Saved');
	});

	it('tells of text a merge lost with "Saved", once', () => {
		expect(announcement(at('saving'), at('saved'), '', LOST)).toEqual({
			said: `Saved. ${LOST}`,
			lostTold: true
		});
	});

	// Found in a full run (WebKit, @F16): the device copy's write reports the status again after
	// the merge's "Saved", and that replaced the news of the lost text with a bare "Saved".
	it('keeps that news when "Saved" is reported again', () => {
		expect(announcement(at('saved'), at('saved', true), `Saved. ${LOST}`, undefined)).toEqual({
			said: `Saved. ${LOST}`,
			lostTold: false
		});
	});
});
