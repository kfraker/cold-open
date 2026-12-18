// Spike 2.S, model A: ProseMirror's own collaboration (prosemirror-collab).
// The server keeps one ordered list of steps. A browser sends its unconfirmed steps
// with the version it built them on; if someone else got in first, the server refuses,
// the browser takes the missing steps, re-bases its own on top, and tries again.

import { Extension, type Editor } from '@tiptap/core';
import { collab, getVersion, receiveTransaction, sendableSteps } from 'prosemirror-collab';
import { history, redo, undo } from '@tiptap/pm/history';
import { Step } from '@tiptap/pm/transform';
import { batched, type Sync, type SyncOptions } from './sync';

export function pmExtensions(clientID: string) {
	return [
		Extension.create({
			name: 'pmCollab',
			addProseMirrorPlugins: () => [collab({ version: 0, clientID }), history()],
			addKeyboardShortcuts() {
				return {
					'Mod-z': () => undo(this.editor.state, this.editor.view.dispatch),
					'Mod-y': () => redo(this.editor.state, this.editor.view.dispatch),
					'Shift-Mod-z': () => redo(this.editor.state, this.editor.view.dispatch)
				};
			}
		})
	];
}

export async function loadPmDoc(relay: string) {
	const r = await fetch(`${relay}/pm/doc`);
	return (await r.json()).doc as object;
}

export function pmSync(editor: Editor, opts: SyncOptions): Sync {
	let online = true;
	let pushing = false;
	let pulling = false;
	let stream: EventSource | null = null;
	let timer: ReturnType<typeof setInterval> | undefined;
	const counters = { pushes: 0, refused: 0, pulls: 0, received: 0 };

	function apply(data: { steps: unknown[]; clientIDs: (string | number)[]; from: number }) {
		const version = getVersion(editor.state);
		const from = data.from;
		if (from > version) return void pull(); // a gap: fetch what's missing
		const skip = version - from;
		const steps = data.steps.slice(skip);
		if (!steps.length) return;
		const schema = editor.schema;
		const tr = receiveTransaction(
			editor.state,
			steps.map((s) => Step.fromJSON(schema, s)),
			data.clientIDs.slice(skip)
		);
		tr.setMeta('remote', true);
		counters.received += steps.length;
		editor.view.dispatch(tr);
	}

	async function pull() {
		if (!online || pulling) return;
		pulling = true;
		counters.pulls++;
		try {
			await pullNow();
		} finally {
			pulling = false;
		}
		push();
	}

	async function push() {
		if (!online || pushing) return;
		const sendable = sendableSteps(editor.state);
		if (!sendable) return;
		pushing = true;
		counters.pushes++;
		try {
			const r = await fetch(`${opts.relay}/pm/push`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					version: sendable.version,
					steps: sendable.steps.map((s) => s.toJSON()),
					clientID: sendable.clientID,
					user: opts.user
				})
			});
			const data = await r.json();
			if (r.status === 409) {
				// Someone else got in first: take their steps, re-base ours, try again.
				counters.refused++;
				if (online) apply({ ...data, from: sendable.version });
			} else if (opts.transport === 'poll') {
				// Our own steps come back from the server, which confirms them.
				await pullNow();
			}
		} finally {
			pushing = false;
		}
		if (sendableSteps(editor.state)) push();
	}

	async function pullNow() {
		const since = getVersion(editor.state);
		const r = await fetch(`${opts.relay}/pm/pull?since=${since}`);
		if (online) apply({ ...(await r.json()), from: since });
	}

	function start() {
		if (opts.transport === 'sse') {
			stream = new EventSource(`${opts.relay}/pm/stream?since=${getVersion(editor.state)}`);
			stream.onmessage = (e) => {
				if (online) {
					apply(JSON.parse(e.data));
					push();
				}
			};
		} else {
			timer = setInterval(pull, opts.pollMs);
		}
	}
	function stop() {
		stream?.close();
		stream = null;
		clearInterval(timer);
	}

	const soon = batched(push, opts.batchMs);
	editor.on('transaction', ({ transaction }) => {
		if (transaction.docChanged && !transaction.getMeta('remote')) soon();
	});
	start();

	return {
		counters,
		setOnline(on: boolean) {
			if (on === online) return;
			online = on;
			if (on) {
				start();
				pull();
			} else stop();
		},
		pending: () => !!sendableSteps(editor.state) || pushing,
		position: () => getVersion(editor.state),
		undo: () => undo(editor.state, editor.view.dispatch),
		redo: () => redo(editor.state, editor.view.dispatch),
		destroy: stop
	};
}
