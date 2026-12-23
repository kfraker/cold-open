// Autosave (story 2.6): sends the editor's changes to the server about a second after typing
// pauses, as ProseMirror's own collaboration does (spike 2.S). The server takes changes built on
// its latest version; if another editor's came first, it answers with those, and this builds on
// them and sends again. Every request has a time limit, and a failed one is tried again with a
// growing wait, so a lost answer never leaves changes unsent. Until the server confirms them,
// changes that couldn't be sent are kept on the device, so they survive going offline, the sign-in
// running out, or leaving the page, and are sent when the script is next opened here.
import type { Node as PmNode } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { Step } from '@tiptap/pm/transform';
import { receiveTransaction, sendableSteps } from 'prosemirror-collab';
import { MAX_STEPS } from './script-doc.ts';

/**
 * Where saving is. `saved`: the server has every change. `saving`: changes are on their way.
 * `offline`: the network is down; they're sent once it's back. `retrying`: the server didn't
 * answer, or had a problem; they're sent again shortly. `signed-out`: the sign-in has ended; they're
 * sent once the writer signs in again. `no-access`: the writer is no longer on the project, so
 * nothing is sent (threat T14). `stuck`: the server can't take them as they are (they were built on
 * a version it no longer keeps, or don't fit the script); they're kept on the device for story 2.7
 * to merge.
 */
export type SaveStatus =
	'saved' | 'saving' | 'offline' | 'retrying' | 'signed-out' | 'no-access' | 'stuck';

/** The words for a status, and whether they warn. `kept`: the changes are kept on the device. */
export function statusText(status: SaveStatus, kept: boolean): { text: string; warn: boolean } {
	const here = kept ? 'saved on this device' : 'not saved';
	switch (status) {
		case 'saved':
			return { text: 'Saved', warn: false };
		case 'saving':
			return { text: 'Saving…', warn: false };
		case 'offline':
			return { text: `Offline – ${here}`, warn: !kept };
		case 'retrying':
			return { text: 'Couldn’t save – trying again', warn: true };
		case 'signed-out':
			return { text: `Signed out – ${here}`, warn: true };
		case 'no-access':
			return { text: 'Not saved – no access', warn: true };
		case 'stuck':
			return { text: `Couldn’t save – ${here}`, warn: true };
	}
}

/** The script as the server last confirmed it, which the editor's unsent changes build on. */
export interface Base {
	doc: PmNode;
	version: number;
}

/** What's kept on the device while changes are unsent: enough to rebuild the editor as it was. */
export interface Unsent {
	/**
	 * The script as the server last confirmed it, as ProseMirror's JSON in text, and its version.
	 * Text, made once for each version, as it's kept with every change while saving is held up:
	 * making and copying a 150-page script's JSON each time doubled the time from a key to the
	 * screen with the CPU 4× slower (typing benchmark, story 2.6).
	 */
	doc: string;
	version: number;
	/** The editor's id, so its changes are known as its own if they reached the server after all. */
	clientID: string;
	/** The unsent changes, as ProseMirror's JSON. */
	steps: unknown[];
	/** Where the cursor was. */
	selection: { anchor: number; head: number };
}

/** The editor, as saving needs it. */
export interface SavingEditor {
	readonly state: EditorState;
	dispatch(tr: Transaction): void;
}

/** A save as sent to the server. */
export interface SaveRequest {
	version: number;
	clientID: string;
	steps: unknown[];
}

export interface SaverOptions {
	editor: SavingEditor;
	clientID: string;
	base: Base;
	/** Sends a save, and gives the server's answer. */
	send: (save: SaveRequest, signal: AbortSignal) => Promise<Response>;
	/**
	 * Keeps the unsent changes on the device, or forgets them (null). Says whether it worked: a
	 * browser with no room, or in a mode that keeps nothing, can't keep them.
	 */
	keep: (unsent: Unsent | null) => Promise<boolean>;
	/** Told whenever the status changes, and whether the changes are kept on the device. */
	onstatus: (status: SaveStatus, kept: boolean) => void;
	/** Whether the editor was rebuilt from changes kept on the device, which are forgotten once sent. */
	kept?: boolean;
	/** Whether the browser thinks it's online. */
	online?: () => boolean;
	/** How long typing pauses before saving. */
	pause?: number;
	/** How long a save may take before it's given up and tried again. */
	timeout?: number;
	/** How long to wait before each retry, the last repeated. */
	backoff?: readonly number[];
}

/**
 * The largest save that's asked to finish even if the page closes (`keepalive`). Browsers refuse
 * such a request over 64 KB in all, so a larger one goes as usual (code review).
 */
export const KEEPALIVE_LIMIT = 60_000;

/**
 * How to send a save. While the page is hidden, and so may be closing, a small one is asked to
 * finish whatever happens to the page. A larger one, or any while it's shown, is sent as usual: a
 * hidden tab's retries otherwise failed for good once its changes passed the limit.
 */
export function saveRequest(save: SaveRequest, signal: AbortSignal, hidden: boolean): RequestInit {
	const body = JSON.stringify(save);
	return {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body,
		signal,
		keepalive: hidden && new TextEncoder().encode(body).length <= KEEPALIVE_LIMIT
	};
}

/** The waits before retrying: 1, 2, 4, 8 and 16 seconds, then every 30. */
export const BACKOFF = [1000, 2000, 4000, 8000, 16000, 30000] as const;

/** What the server said, or why there's no answer. */
type Outcome =
	| { kind: 'saved'; version: number }
	| { kind: 'behind'; version: number; steps: unknown[]; clientIDs: string[] }
	| { kind: 'gone' | 'invalid' | 'signed-out' | 'no-access' | 'offline' | 'retrying' };

/** Statuses that stop saving until something changes: the writer signs in, or for good. */
const BLOCKED: ReadonlySet<SaveStatus> = new Set(['signed-out', 'no-access', 'stuck']);

export class Saver {
	#options: Required<SaverOptions>;
	#base: Base;
	/** The base as kept on the device, made when first needed. */
	#baseJSON: { doc: PmNode; text: string } | undefined;
	#status: SaveStatus = 'saved';
	#kept = false;
	#running = false;
	/** A save was asked for while one was on its way. */
	#again = false;
	#pauseTimer: ReturnType<typeof setTimeout> | undefined;
	#retryTimer: ReturnType<typeof setTimeout> | undefined;
	#failures = 0;
	#waiting: ((saved: boolean) => void)[] = [];
	#keeping: Promise<void> | undefined;
	#keepAgain = false;
	#destroyed = false;

	constructor(options: SaverOptions) {
		this.#options = {
			online: () => navigator.onLine,
			pause: 1000,
			timeout: 10_000,
			backoff: BACKOFF,
			kept: false,
			...options
		};
		this.#base = options.base;
		this.#kept = this.#options.kept;
	}

	get status(): SaveStatus {
		return this.#status;
	}

	/** Whether any change isn't confirmed by the server yet. */
	get unsaved(): boolean {
		return this.#status !== 'saved' || sendableSteps(this.#options.editor.state) !== null;
	}

	/** The script changed in the editor: saves about a second after typing pauses. */
	changed(): void {
		// Threat T14: someone taken off the project keeps nothing more on the device.
		if (this.#destroyed || this.#status === 'no-access') return;
		if (!sendableSteps(this.#options.editor.state)) return;
		// While saving is held up, each change is kept on the device at once, so even the last one
		// survives the page closing (found in testing: one typed just before a reload was lost).
		if (BLOCKED.has(this.#status) || this.#retryTimer) {
			void this.#keep();
			// Stuck, a change may be what fixes it, such as deleting a paste that made the script too
			// long: it's sent after the usual pause (code review).
			if (this.#status !== 'stuck') return;
		}
		if (this.#status === 'saved') this.#setStatus('saving');
		clearTimeout(this.#pauseTimer);
		this.#pauseTimer = setTimeout(() => {
			this.#pauseTimer = undefined;
			void this.#run();
		}, this.#options.pause);
	}

	/**
	 * Saves now, and says whether every change reached the server. Gives up at once on any failure,
	 * which is still retried as usual.
	 */
	flush(): Promise<boolean> {
		if (!this.unsaved) return Promise.resolve(true);
		if (this.#destroyed || this.#status === 'no-access') return Promise.resolve(false);
		const settled = new Promise<boolean>((resolve) => this.#waiting.push(resolve));
		this.retry();
		return settled;
	}

	/** Tries again now: the network is back, or the writer signed in again. */
	retry(): void {
		if (this.#destroyed || this.#status === 'no-access') return;
		clearTimeout(this.#pauseTimer);
		clearTimeout(this.#retryTimer);
		this.#pauseTimer = this.#retryTimer = undefined;
		void this.#run();
	}

	/**
	 * Keeps any unsent changes on the device now, as the page is hidden or closed and may not get
	 * an answer to its last save.
	 */
	async keepOnDevice(): Promise<void> {
		if (this.#status !== 'no-access' && sendableSteps(this.#options.editor.state))
			await this.#keep();
	}

	/** Stops saving: the editor has gone. Unsent changes stay on the device. */
	destroy(): void {
		this.#destroyed = true;
		clearTimeout(this.#pauseTimer);
		clearTimeout(this.#retryTimer);
		this.#settle(false);
	}

	async #run(): Promise<void> {
		if (this.#running) {
			this.#again = true;
			return;
		}
		this.#running = true;
		try {
			while (!this.#destroyed) {
				this.#again = false;
				const sendable = sendableSteps(this.#options.editor.state);
				if (!sendable) {
					this.#failures = 0;
					await this.#forget();
					this.#setStatus('saved');
					this.#settle(true);
					return;
				}
				// A status that warns stays until a save works, so it doesn't flicker with each retry.
				const steps = sendable.steps.slice(0, MAX_STEPS);
				const outcome = await this.#send({
					version: sendable.version,
					clientID: this.#options.clientID,
					steps: steps.map((step) => step.toJSON())
				});
				if (this.#destroyed) return;
				if (outcome.kind === 'saved') {
					this.#confirm(steps, outcome.version);
					this.#failures = 0;
					if (this.#status !== 'saving') this.#setStatus('saving');
					// More was typed meanwhile: it's sent once typing pauses, unless that's already passed.
					if (
						sendableSteps(this.#options.editor.state) &&
						this.#pauseTimer &&
						!this.#waiting.length
					)
						return;
					continue;
				}
				if (outcome.kind === 'behind') {
					// An answer that can't be read is treated as the server refusing the save.
					if (!this.#catchUp(outcome.steps, outcome.clientIDs, outcome.version)) {
						await this.#fail('invalid');
						return;
					}
					continue;
				}
				await this.#fail(outcome.kind);
				return;
			}
		} finally {
			this.#running = false;
			// Asked for again just as this one ended (perhaps a flush, the moment after a failure was
			// reported): it goes now, unless a retry is already waiting its turn.
			if (this.#again && !this.#retryTimer && !this.#destroyed) void this.#run();
		}
	}

	/** Sends a save, with a time limit, and reads the answer. */
	async #send(save: SaveRequest): Promise<Outcome> {
		const controller = new AbortController();
		const limit = setTimeout(() => controller.abort(), this.#options.timeout);
		try {
			const response = await this.#options.send(save, controller.signal);
			if (response.status === 401) return { kind: 'signed-out' };
			if (response.status === 403 || response.status === 404) return { kind: 'no-access' };
			if (response.status >= 400 && response.status < 500) return { kind: 'invalid' };
			if (!response.ok) return { kind: 'retrying' };
			const answer = (await response.json()) as
				| { result: 'saved'; version: number }
				| { result: 'behind'; version: number; steps: unknown[]; clientIDs: string[] }
				| { result: 'gone' };
			if (answer.result === 'gone') return { kind: 'gone' };
			if (answer.result === 'saved') return { kind: 'saved', version: answer.version };
			const { version, steps, clientIDs } = answer;
			return { kind: 'behind', version, steps, clientIDs };
		} catch {
			// No answer in time, or none at all.
			if (controller.signal.aborted) return { kind: 'retrying' };
			return { kind: this.#options.online() ? 'retrying' : 'offline' };
		} finally {
			clearTimeout(limit);
		}
	}

	/** The server took `steps`, the first of the editor's unsent changes. */
	#confirm(steps: readonly Step[], version: number) {
		const { editor, clientID } = this.#options;
		this.#base = { doc: applyAll(this.#base.doc, steps), version };
		editor.dispatch(
			receiveTransaction(
				editor.state,
				steps,
				steps.map(() => clientID)
			)
		);
	}

	/**
	 * Other editors' changes came first: builds on them (and on any of this one's own). Says
	 * whether it could.
	 */
	#catchUp(json: unknown[], clientIDs: string[], version: number): boolean {
		const { editor } = this.#options;
		let steps: Step[];
		let doc: PmNode;
		try {
			steps = json.map((step) => Step.fromJSON(editor.state.schema, step));
			doc = applyAll(this.#base.doc, steps);
		} catch {
			return false;
		}
		this.#base = { doc, version };
		editor.dispatch(
			receiveTransaction(editor.state, steps, clientIDs, { mapSelectionBackward: true })
		);
		return true;
	}

	async #fail(kind: Exclude<Outcome['kind'], 'saved' | 'behind'>) {
		if (kind === 'no-access') {
			// What's unsent is kept, and nothing more after it: "not found" is also the answer for a
			// project in Recently deleted, which its owner can still restore (code review). Threat
			// T14: the project list forgets copies of projects the writer is no longer on.
			await this.#keep();
			this.#setStatus('no-access');
		} else {
			await this.#keep();
			this.#setStatus(kind === 'gone' || kind === 'invalid' ? 'stuck' : kind);
		}
		this.#settle(false);
		if (kind === 'offline' || kind === 'retrying') {
			const { backoff } = this.#options;
			const wait = backoff[Math.min(this.#failures, backoff.length - 1)]!;
			this.#failures++;
			this.#retryTimer = setTimeout(() => {
				this.#retryTimer = undefined;
				void this.#run();
			}, wait);
		}
	}

	/** Keeps the unsent changes on the device. */
	/**
	 * Keeps the unsent changes on the device, one write at a time: changes made during a write are
	 * kept by another straight after it, so writes never pile up or land out of order.
	 */
	#keep(): Promise<void> {
		if (this.#keeping) {
			this.#keepAgain = true;
			return this.#keeping;
		}
		this.#keeping = (async () => {
			do {
				this.#keepAgain = false;
				await this.#write();
			} while (this.#keepAgain);
		})().finally(() => (this.#keeping = undefined));
		return this.#keeping;
	}

	async #write() {
		const { editor, clientID } = this.#options;
		// Sent meanwhile: there's nothing to keep, and the copy is forgotten as it's saved.
		const sendable = sendableSteps(editor.state);
		if (!sendable) return;
		const { anchor, head } = editor.state.selection;
		this.#kept = await this.#options.keep({
			doc: this.#baseAsText(),
			version: this.#base.version,
			clientID,
			steps: sendable.steps.map((step) => step.toJSON()),
			selection: { anchor, head }
		});
		this.#options.onstatus(this.#status, this.#kept);
	}

	/** The base as text, made again only once it has changed. */
	#baseAsText(): string {
		const { doc } = this.#base;
		if (this.#baseJSON?.doc !== doc) this.#baseJSON = { doc, text: JSON.stringify(doc.toJSON()) };
		return this.#baseJSON.text;
	}

	/** Forgets the device copy, if there may be one. */
	async #forget() {
		// After any write still going, so it can't put back a copy of changes now saved.
		await this.#keeping;
		if (this.#kept || this.#status !== 'saved') await this.#options.keep(null);
		this.#kept = false;
	}

	#setStatus(status: SaveStatus) {
		this.#status = status;
		this.#options.onstatus(status, this.#kept);
	}

	#settle(saved: boolean) {
		for (const resolve of this.#waiting.splice(0)) resolve(saved);
	}
}

/** A script with steps applied, as the server applied them. */
function applyAll(doc: PmNode, steps: readonly Step[]): PmNode {
	for (const step of steps) {
		const result = step.apply(doc);
		if (!result.doc) throw new Error(result.failed!);
		doc = result.doc;
	}
	return doc;
}
