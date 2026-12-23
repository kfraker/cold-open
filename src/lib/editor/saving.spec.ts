import type { Node as PmNode } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { Step } from '@tiptap/pm/transform';
import { collab } from 'prosemirror-collab';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scriptType } from '../script-types.ts';
import { emptyDoc, MAX_STEPS, scriptSchema } from './script-doc.ts';
import {
	BACKOFF,
	KEEPALIVE_LIMIT,
	Saver,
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
		if (save.version > version) return Response.json({ result: 'gone' });
		if (save.version < version) {
			const since = this.steps.slice(save.version);
			return Response.json({
				result: 'behind',
				version,
				steps: since.map((s) => s.step),
				clientIDs: since.map((s) => s.clientID)
			});
		}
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

	get text() {
		return this.doc.textContent;
	}
}

/** An editor at the server's version, with saving, and what it was told. */
function setUp(
	options: { kept?: boolean; keepWorks?: boolean; online?: boolean; keepTakes?: number } = {}
) {
	const server = new FakeServer();
	let state = EditorState.create({
		doc: server.doc,
		plugins: [collab({ version: server.steps.length, clientID: 'me' })]
	});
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
	const saver = new Saver({
		editor,
		clientID: 'me',
		base: { doc: server.doc, version: 0 },
		send: server.send,
		keep: async (unsent) => {
			// Keeping takes a while, if asked; forgetting is quick, so a forget could overtake a keep.
			if (unsent && options.keepTakes)
				await new Promise((done) => setTimeout(done, options.keepTakes));
			device.push(unsent);
			return options.keepWorks ?? true;
		},
		onstatus: (status, kept) => statuses.push({ status, kept }),
		online: () => options.online ?? true,
		kept: options.kept
	});
	/** Types at the end of the first line, as the writer would. */
	const type = (text: string) => {
		editor.dispatch(state.tr.insertText(text, state.doc.child(0).nodeSize - 1));
		saver.changed();
	};
	const last = () => statuses.at(-1);
	return { server, editor, saver, type, statuses, device, last };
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
		// Signed in again while a write is going, with another waiting: it's saved, so the waiting
		// write keeps nothing, and the copy is forgotten after the one going.
		type('E');
		type('F');
		saver.retry();
		await vi.advanceTimersByTimeAsync(200);
		expect(server.text).toBe('ABCDEF');
		expect(device.at(-1)).toBeNull();
		expect(device).toHaveLength(5);
	});

	it('ignores a change that leaves nothing to send, such as another editor’s', async () => {
		const { saver, last, server } = setUp();
		saver.changed();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(last()).toBeUndefined();
		expect(server.saves).toEqual([]);
	});

	it('keeps where the cursor was with the device copy', async () => {
		const { server, type, editor, device } = setUp();
		server.next = [401];
		type('ABC');
		editor.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 2)));
		await vi.advanceTimersByTimeAsync(1000);
		expect(device.at(-1)?.selection).toEqual({ anchor: 2, head: 2 });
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
