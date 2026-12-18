// Spike 2.S, model B: Yjs, through TipTap's free Collaboration extension.
// Each browser keeps a copy that can always merge with any other. The server only
// stores and forwards updates; it never has to order or refuse them.

import type { Editor } from '@tiptap/core';
import Collaboration from '@tiptap/extension-collaboration';
import * as Y from 'yjs';
import { batched, fromBase64, toBase64, type Sync, type SyncOptions } from './sync';

const REMOTE = 'remote';
// ?ymerge=0: send and apply updates one by one instead of combining them with Y.mergeUpdates.
const MERGE = new URLSearchParams(location.search).get('ymerge') !== '0';
// ?ygc=0: keep deleted content (no garbage collection).
const GC = new URLSearchParams(location.search).get('ygc') !== '0';

export function yExtensions(ydoc: Y.Doc) {
	return [Collaboration.configure({ document: ydoc })];
}

/** Fetch everything the server has, as one Y.Doc, and where the log ends. */
export async function loadYDoc(relay: string) {
	const ydoc = new Y.Doc({ gc: GC });
	const r = await fetch(`${relay}/y/pull?since=0`);
	const data = (await r.json()) as { next: number; updates: string[] };
	for (const u of data.updates) Y.applyUpdate(ydoc, fromBase64(u), REMOTE);
	return { ydoc, next: data.next };
}

export function ySync(editor: Editor, ydoc: Y.Doc, start: number, opts: SyncOptions): Sync {
	let online = true;
	let pushing = false;
	let pulling = false;
	let next = start;
	let stream: EventSource | null = null;
	let timer: ReturnType<typeof setInterval> | undefined;
	let queue: Uint8Array[] = [];
	const counters = { pushes: 0, pulls: 0, received: 0, pushedBytes: 0 };

	const soon = batched(() => push(), opts.batchMs);
	ydoc.on('update', (update: Uint8Array, origin: unknown) => {
		if (origin === REMOTE) return;
		queue.push(update);
		soon();
	});

	function apply(data: { next: number; updates: string[]; from: number }) {
		if (data.from > next) return void pull(); // a gap: fetch what's missing
		const fresh = data.updates.slice(next - data.from);
		next = Math.max(next, data.next);
		if (!fresh.length) return;
		counters.received += fresh.length;
		if (MERGE) Y.applyUpdate(ydoc, Y.mergeUpdates(fresh.map(fromBase64)), REMOTE);
		else
			ydoc.transact(() => fresh.forEach((u) => Y.applyUpdate(ydoc, fromBase64(u), REMOTE)), REMOTE);
	}

	async function pull() {
		if (!online || pulling) return;
		pulling = true;
		counters.pulls++;
		try {
			const since = next;
			const r = await fetch(`${opts.relay}/y/pull?since=${since}`);
			if (online) apply({ ...(await r.json()), from: since });
		} finally {
			pulling = false;
		}
	}

	async function push() {
		if (!online || pushing || !queue.length) return;
		pushing = true;
		const sent = queue;
		const updates = MERGE ? [Y.mergeUpdates(queue)] : queue;
		queue = [];
		counters.pushes++;
		counters.pushedBytes += updates.reduce((n, u) => n + u.length, 0);
		try {
			const r = await fetch(`${opts.relay}/y/push`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					updates: updates.map(toBase64),
					user: opts.user,
					client: ydoc.clientID
				})
			});
			if (!r.ok) throw new Error(String(r.status));
		} catch (e) {
			queue = [...sent, ...queue]; // keep it for the next try
			throw e;
		} finally {
			pushing = false;
		}
		if (queue.length) push();
	}

	function startReceiving() {
		if (opts.transport === 'sse') {
			stream = new EventSource(`${opts.relay}/y/stream?since=${next}`);
			stream.onmessage = (e) => online && apply(JSON.parse(e.data));
		} else {
			timer = setInterval(pull, opts.pollMs);
		}
	}
	function stop() {
		stream?.close();
		stream = null;
		clearInterval(timer);
	}
	startReceiving();

	return {
		counters,
		setOnline(on: boolean) {
			if (on === online) return;
			online = on;
			if (on) {
				startReceiving();
				pull();
				push();
			} else stop();
		},
		pending: () => queue.length > 0 || pushing,
		position: () => next,
		undo: () => editor.commands.undo(),
		redo: () => editor.commands.redo(),
		destroy: stop
	};
}
