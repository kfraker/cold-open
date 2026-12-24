// Autosave (story 2.6): sends the editor's changes to the server about a second after typing
// pauses, as ProseMirror's own collaboration does (spike 2.S). The server takes changes built on
// its latest version; if another editor's came first, it answers with those, and this builds on
// them and sends again. Every request has a time limit, and a failed one is tried again with a
// growing wait, so a lost answer never leaves changes unsent.
//
// Story 2.7: every change is kept on the device before it's sent, until the server confirms it, so
// changes survive going offline, the sign-in running out, leaving the page, a reload or a crashed
// tab, and are sent when the script is next opened here. When the server's copy has changed too,
// the editor builds on its changes; what that can't keep (text typed into lines deleted elsewhere)
// is listed for the writer, and a snapshot of the server's copy is saved first (merge.ts).
import type { Node as PmNode } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { Step } from '@tiptap/pm/transform';
import { receiveTransaction, sendableSteps } from 'prosemirror-collab';
import { capLost, diffSteps, lostInMerge } from './merge.ts';
import { MAX_STEPS } from './script-doc.ts';

/**
 * Where saving is. `saved`: the server has every change. `saving`: changes are on their way.
 * `offline`: the network is down; they're sent once it's back. `retrying`: the server didn't
 * answer, or had a problem; they're sent again shortly. `signed-out`: the sign-in has ended; they're
 * sent once the writer signs in again. `no-access`: the writer is no longer on the project, so
 * nothing is sent (threat T14). `stuck`: the server can't take them as they are (they don't fit
 * the script); they're kept on the device, and sent again after the next change.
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

/** A save status, and whether the changes are kept on the device. */
export type StatusShown = { status: SaveStatus; kept: boolean };

/**
 * What screen readers are told, politely, as the status goes from `before` to `after`, given what
 * they were last told (`said`): problems, and that all is saved again after one. Not each
 * "Saving…" and "Saved" as the writer types, which would talk over them every few seconds. Text a
 * merge couldn't keep (`lost`, the notice's heading, story 2.7) is told with "Saved", which would
 * otherwise replace it at once. `lostTold`: it was.
 */
export function announcement(
	before: StatusShown,
	after: StatusShown,
	said: string,
	lost: string | undefined
): { said: string; lostTold: boolean } {
	const was = statusText(before.status, before.kept);
	const now = statusText(after.status, after.kept);
	if (now.warn && now.text !== was.text) return { said: now.text, lostTold: false };
	if (after.status === 'saved' && lost) return { said: `${now.text}. ${lost}`, lostTold: true };
	// Only as "Saved" is new: the device copy's write reports it again, which replaced the news of
	// lost text with a bare "Saved" (found in a full run, WebKit, @F16).
	if (after.status === 'saved' && said && now.text !== was.text)
		return { said: now.text, lostTold: false };
	return { said, lostTold: false };
}

/** The script as the server last confirmed it, which the editor's unsent changes build on. */
export interface Base {
	doc: PmNode;
	version: number;
}

/** What's kept on the device while changes are unsent: enough to rebuild the editor as it was. */
export interface Unsent {
	/**
	 * A version of the script the server confirmed, as ProseMirror's JSON in text, and its version.
	 * Text, made again only while the writer pauses, as it's kept with every change: making and
	 * copying a 150-page script's JSON each time doubled the time from a key to the screen with the
	 * CPU 4× slower (typing benchmark, stories 2.6 and 2.7).
	 */
	doc: string;
	version: number;
	/** The editor's id, so its changes are known as its own if they reached the server after all. */
	clientID: string;
	/**
	 * The editor's changes since that version, as ProseMirror's JSON: those it hasn't sent, after
	 * any the server has confirmed since the text was made, which it knows as this editor's own
	 * when they come back.
	 */
	steps: unknown[];
	/**
	 * How many of the first steps the server has confirmed. Story 2.7: if the server no longer keeps
	 * the changes after this version, these are known to be in its copy, not sent again (code
	 * review: they were saved twice).
	 */
	saved?: number;
	/** Where the cursor was. */
	selection: { anchor: number; head: number };
	/**
	 * The changes were merged with the server's, and a snapshot of its copy is saved with the next
	 * save (story 2.7): with what the merge lost, to list for the writer once it's saved.
	 */
	merged?: Merged;
}

/** A merge waiting for its snapshot to be saved: what it lost, to list for the writer. */
export interface Merged {
	lost: string[];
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
	/**
	 * These changes were merged with others: the server saves its copy as a snapshot before taking
	 * them, with what the merge lost (story 2.7).
	 */
	snapshot?: Merged;
}

export interface SaverOptions {
	editor: SavingEditor;
	clientID: string;
	base: Base;
	/** Sends a save, and gives the server's answer. */
	send: (save: SaveRequest, signal: AbortSignal) => Promise<Response>;
	/**
	 * Fetches the script as the server has it now, as `{doc, version}`: for when the changes this
	 * one's are built on were folded into the server's saved copy while it was offline (story 2.7).
	 */
	fetchLatest: (signal: AbortSignal) => Promise<Response>;
	/**
	 * Keeps the unsent changes on the device, or forgets them (null). Says whether it worked: a
	 * browser with no room, or in a mode that keeps nothing, can't keep them.
	 */
	keep: (unsent: Unsent | null) => Promise<boolean>;
	/** Told whenever the status changes, and whether the changes are kept on the device. */
	onstatus: (status: SaveStatus, kept: boolean) => void;
	/** Whether the editor was rebuilt from changes kept on the device, which are forgotten once sent. */
	kept?: boolean;
	/** A merge whose snapshot wasn't saved yet, as kept on the device. */
	merged?: Merged;
	/** How many of the unsent changes, rebuilt from the device, the server had confirmed. */
	saved?: number;
	/**
	 * Told once a merge's snapshot is saved, with the text the merge couldn't keep, which the writer
	 * is shown (decision log, 2026-12-18). Not told of a merge that lost nothing.
	 */
	onlost?: (lost: string[]) => void;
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

/**
 * The most changes of its own the server confirmed that a device copy builds on, after its base:
 * far fewer than the server keeps after folding (KEEP_AFTER_FOLD, 1,000), so the server still has
 * the copy's base even if others write meanwhile.
 */
export const SINCE_MAX = 200;

/** The waits before retrying: 1, 2, 4, 8 and 16 seconds, then every 30. */
export const BACKOFF = [1000, 2000, 4000, 8000, 16000, 30000] as const;

/** What the server said, or why there's no answer. */
type Outcome =
	| { kind: 'saved'; version: number }
	| { kind: 'behind'; version: number; steps: unknown[]; clientIDs: string[] }
	| { kind: 'latest'; version: number; doc: unknown }
	| { kind: 'gone' | 'invalid' | 'signed-out' | 'no-access' | 'offline' | 'retrying' };

/** The editor id given to changes worked out between two copies, which no editor has. */
const BETWEEN_COPIES = '';

/** Statuses that stop saving until something changes: the writer signs in, or for good. */
const BLOCKED: ReadonlySet<SaveStatus> = new Set(['signed-out', 'no-access', 'stuck']);

export class Saver {
	#options: Required<Omit<SaverOptions, 'merged' | 'saved'>>;
	#base: Base;
	/**
	 * A base as kept on the device, as text, made again only once all is saved, while the writer
	 * pauses: `since` are this editor's own changes the server confirmed after it, which lead to the
	 * base now. Changes from anyone else make it again at once, as they'd otherwise be sent back as
	 * this editor's.
	 */
	#copied: { text: string; version: number; since: unknown[] } | undefined;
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
	/** The unsent changes have changed since they were last kept on the device. */
	#dirty = false;
	#destroyed = false;
	/**
	 * Some unsent changes were held up (kept on the device while they couldn't be sent, or from an
	 * earlier visit): merging them with others' saves a snapshot first.
	 */
	#heldUp: boolean;
	/** A merge whose snapshot is sent with the next save. */
	#merged: Merged | undefined;
	/**
	 * How many of the first unsent changes, rebuilt from the device, the server had confirmed, until
	 * it answers a save: they're in its copy, whatever it keeps of its changes.
	 */
	#savedAhead: number;

	constructor(options: SaverOptions) {
		this.#options = {
			online: () => navigator.onLine,
			pause: 1000,
			timeout: 10_000,
			backoff: BACKOFF,
			kept: false,
			onlost: () => {},
			...options
		};
		this.#base = options.base;
		this.#kept = this.#options.kept;
		this.#heldUp = this.#options.kept;
		this.#merged = options.merged && { lost: capLost(options.merged.lost) };
		this.#savedAhead = options.saved ?? 0;
	}

	get status(): SaveStatus {
		return this.#status;
	}

	/** Whether any change isn't confirmed by the server yet, or a merge's snapshot isn't saved. */
	get unsaved(): boolean {
		return (
			this.#status !== 'saved' ||
			sendableSteps(this.#options.editor.state) !== null ||
			this.#merged !== undefined
		);
	}

	/** The script changed in the editor: saves about a second after typing pauses. */
	changed(): void {
		// Threat T14: someone taken off the project keeps nothing more on the device.
		if (this.#destroyed || this.#status === 'no-access') return;
		if (!sendableSteps(this.#options.editor.state)) return;
		// Each change is kept on the device at once, before it's sent, so even the last one survives
		// the page closing or the tab crashing (story 2.7).
		this.#dirty = true;
		void this.#keep();
		if (BLOCKED.has(this.#status) || this.#retryTimer) {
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
			await this.#keep(true);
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
		// Caught up with the server's copy as it is now: "gone" again means it can't be built on.
		let fetched = false;
		try {
			while (!this.#destroyed) {
				this.#again = false;
				const sendable = sendableSteps(this.#options.editor.state);
				// A merge that lost all the writer's changes still saves its snapshot, and lists them.
				if (!sendable && !this.#merged) {
					this.#failures = 0;
					this.#heldUp = false;
					await this.#forget();
					// All is saved, and the writer has paused: the base is made into text for the next
					// change to keep, unless it already is.
					if (this.#copied?.version !== this.#base.version) this.#copyBase();
					this.#setStatus('saved');
					this.#settle(true);
					return;
				}
				// A status that warns stays until a save works, so it doesn't flicker with each retry.
				// Reopened with changes from the device, it's no longer "Saved" (found in e2e repeats).
				if (this.#status === 'saved') this.#setStatus('saving');
				// Kept on the device before it's sent (story 2.7): every change starts a write.
				await this.#keeping;
				if (this.#destroyed) return;
				const steps = sendable?.steps.slice(0, MAX_STEPS) ?? [];
				const merged = this.#merged;
				const outcome = await this.#send({
					// The server's version, which the editor's own count can differ from after catching up
					// with a copy it no longer kept changes for.
					version: this.#base.version,
					clientID: this.#options.clientID,
					steps: steps.map((step) => step.toJSON()),
					...(merged ? { snapshot: merged } : {})
				});
				if (this.#destroyed) return;
				if (outcome.kind === 'saved' || outcome.kind === 'behind') this.#savedAhead = 0;
				if (outcome.kind === 'saved') {
					this.#confirm(steps, outcome.version);
					if (merged && this.#merged === merged) {
						this.#merged = undefined;
						// Kept again without it, so a crash now doesn't save and list it twice (code review).
						this.#dirty = true;
						void this.#keep();
						if (merged.lost.length) this.#options.onlost(merged.lost);
					}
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
				if (outcome.kind === 'gone' && !fetched) {
					// The changes in between were folded away while this was offline: it builds on the
					// difference between the copies instead (story 2.7).
					fetched = true;
					const latest = await this.#fetchLatest();
					if (this.#destroyed) return;
					if (latest.kind !== 'latest') {
						await this.#fail(latest.kind);
						return;
					}
					if (!this.#catchUpWith(latest.doc, latest.version)) {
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
	#send(save: SaveRequest): Promise<Outcome> {
		return this.#ask(
			(signal) => this.#options.send(save, signal),
			(answer) => {
				const read = answer as
					| { result: 'saved'; version: number }
					| { result: 'behind'; version: number; steps: unknown[]; clientIDs: string[] }
					| { result: 'gone' };
				if (read.result === 'gone') return { kind: 'gone' };
				if (read.result === 'saved') return { kind: 'saved', version: read.version };
				const { version, steps, clientIDs } = read;
				return { kind: 'behind', version, steps, clientIDs };
			}
		);
	}

	/** Fetches the script as the server has it now, with a time limit. */
	#fetchLatest(): Promise<Outcome> {
		return this.#ask(
			(signal) => this.#options.fetchLatest(signal),
			(answer) => {
				const { doc, version } = answer as { doc: unknown; version: unknown };
				return typeof version === 'number' ? { kind: 'latest', doc, version } : { kind: 'gone' };
			}
		);
	}

	/** Makes a request with a time limit, and reads the answer, or why there's none. */
	async #ask(
		request: (signal: AbortSignal) => Promise<Response>,
		read: (answer: unknown) => Outcome
	): Promise<Outcome> {
		const controller = new AbortController();
		const limit = setTimeout(() => controller.abort(), this.#options.timeout);
		try {
			const response = await request(controller.signal);
			if (response.status === 401) return { kind: 'signed-out' };
			if (response.status === 403 || response.status === 404) return { kind: 'no-access' };
			if (response.status >= 400 && response.status < 500) return { kind: 'invalid' };
			if (!response.ok) return { kind: 'retrying' };
			return read(await response.json());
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
		this.#copied?.since.push(...steps.map((step) => step.toJSON()));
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
		this.#receive(steps, clientIDs, { doc, version });
		return true;
	}

	/**
	 * The server's copy is now `json`, at `version`, and the changes in between aren't kept: builds
	 * on the difference between it and the copy this one's changes are built on. Says whether it
	 * could.
	 */
	#catchUpWith(json: unknown, version: number): boolean {
		let doc: PmNode;
		try {
			doc = this.#options.editor.state.schema.nodeFromJSON(json);
			doc.check();
		} catch {
			return false;
		}
		// Changes rebuilt from the device that the server had already confirmed are in its copy.
		const unsent = sendableSteps(this.#options.editor.state)?.steps ?? [];
		const ahead = Math.min(this.#savedAhead, unsent.length);
		if (ahead) this.#confirm(unsent.slice(0, ahead), this.#base.version + ahead);
		this.#savedAhead = 0;
		const steps = diffSteps(this.#base.doc, doc);
		this.#receive(
			steps,
			steps.map(() => BETWEEN_COPIES),
			{ doc, version }
		);
		return true;
	}

	/**
	 * Builds the editor's unsent changes on `steps`, which move the base on to `next`. If others'
	 * changes are among them, and this one's held-up changes are merged with them, or the merge loses
	 * some text, a snapshot is saved with the next save, and what was lost is listed once it is.
	 */
	#receive(steps: Step[], clientIDs: string[], next: Base) {
		const { editor, clientID } = this.#options;
		// The editor's own changes that reached the server come first (prosemirror-collab).
		let mine = 0;
		while (mine < clientIDs.length && clientIDs[mine] === clientID) mine++;
		const unsent = sendableSteps(editor.state)?.steps.slice(mine) ?? [];
		if (unsent.length && mine < steps.length) {
			const base = applyAll(this.#base.doc, steps.slice(0, mine));
			const lost = lostInMerge(base, unsent, steps.slice(mine));
			if (this.#heldUp || lost.length || this.#merged)
				this.#merged = { lost: capLost([...(this.#merged?.lost ?? []), ...lost]) };
		}
		this.#base = next;
		if (mine === steps.length) this.#copied?.since.push(...steps.map((step) => step.toJSON()));
		else this.#copied = undefined;
		editor.dispatch(
			receiveTransaction(editor.state, steps, clientIDs, { mapSelectionBackward: true })
		);
		// Kept again built on the new base, with the merge waiting for its snapshot.
		if (unsent.length || this.#merged) {
			this.#dirty = true;
			void this.#keep();
		}
	}

	/**
	 * Saving failed: keeps the unsent changes on the device, and says why. Any answer that isn't a
	 * failure, where one was expected (a script fetched in place of a save's answer), is the server
	 * refusing the save.
	 */
	async #fail(kind: Outcome['kind']) {
		this.#heldUp = true;
		if (kind === 'no-access') {
			// What's unsent is kept, and nothing more after it: "not found" is also the answer for a
			// project in Recently deleted, which its owner can still restore (code review). Threat
			// T14: the project list forgets copies of projects the writer is no longer on.
			await this.#keep();
			this.#setStatus('no-access');
		} else {
			await this.#keep();
			this.#setStatus(
				kind === 'offline' || kind === 'retrying' || kind === 'signed-out' ? kind : 'stuck'
			);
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

	/**
	 * Keeps the unsent changes on the device, one write at a time: changes made during a write are
	 * kept by another straight after it, so writes never pile up or land out of order.
	 */
	#keep(force = false): Promise<void> {
		// Kept already, as they are now: a failure after a change doesn't write them again.
		if (!force && !this.#dirty && !this.#keeping) return Promise.resolve();
		if (this.#keeping) {
			this.#keepAgain = true;
			return this.#keeping;
		}
		this.#keeping = (async () => {
			do {
				this.#keepAgain = false;
				this.#dirty = false;
				await this.#write();
			} while (this.#keepAgain);
		})().finally(() => (this.#keeping = undefined));
		return this.#keeping;
	}

	async #write() {
		const { editor, clientID } = this.#options;
		// A merge waiting for its snapshot is kept even if it left nothing to send. (Nothing else can
		// have been sent meanwhile: a save waits for the write in progress.)
		const sendable = sendableSteps(editor.state);
		const { anchor, head } = editor.state.selection;
		// Made now only if there's none, or this editor's changes since have grown long: the server
		// keeps only so many (KEEP_AFTER_FOLD), and the copy has to build on one it still has.
		if (!this.#copied || this.#copied.since.length > SINCE_MAX) this.#copyBase();
		const copied = this.#copied!;
		this.#kept = await this.#options.keep({
			doc: copied.text,
			version: copied.version,
			clientID,
			steps: [...copied.since, ...(sendable?.steps.map((step) => step.toJSON()) ?? [])],
			selection: { anchor, head },
			// Rebuilt from the device, the first of its unsent changes may be confirmed already.
			saved: copied.since.length + this.#savedAhead,
			...(this.#merged ? { merged: this.#merged } : {})
		});
		// One that couldn't be kept is tried again next time.
		if (!this.#kept) this.#dirty = true;
		this.#options.onstatus(this.#status, this.#kept);
	}

	/** Makes the base as kept on the device, as text. */
	#copyBase() {
		const { doc, version } = this.#base;
		this.#copied = { text: JSON.stringify(doc.toJSON()), version, since: [] };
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
