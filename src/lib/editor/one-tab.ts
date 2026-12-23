// One tab edits a script at a time (owner's choice, 2026-12-22, story 2.6). Tabs of the same
// browser share one device copy of a script's unsent changes, so two editing at once could
// overwrite each other's, or send under the same editor id. The tab that opens a script first
// holds a Web Lock named for it; another tab can take it over, once the first has saved what it
// has, told over a BroadcastChannel. A tab that closes or crashes lets go of its lock by itself.
// A browser without Web Locks or BroadcastChannel edits in every tab, as before (code review).

/** How long taking over waits for the other tab to say it has saved, at most. */
export const HANDOVER_WAIT = 5000;

export interface ScriptLockOptions {
	/** Another tab took the script: save what this one has. Told the other tab once it's done. */
	onlost: () => Promise<void>;
	/** How long taking over waits for the other tab, at most. */
	handover?: number;
}

/** Whether this browser can keep a script to one tab. */
const supported = () =>
	typeof navigator.locks?.request === 'function' && typeof BroadcastChannel === 'function';

/** A tab's hold on editing one project's script. */
export class ScriptLock {
	readonly #name: string;
	readonly #options: Required<ScriptLockOptions>;
	readonly #channel: BroadcastChannel | undefined;
	#release: (() => void) | undefined;
	/** The browser's request for the lock, settled once it's let go or taken. */
	#requested: Promise<unknown> = Promise.resolve();
	#closed = false;
	/** Another tab took the script, and this one is saving for it. */
	#handingOver = false;

	constructor(projectId: string, options: ScriptLockOptions) {
		this.#name = `cold-open:script:${projectId}`;
		this.#options = { handover: HANDOVER_WAIT, ...options };
		if (supported()) this.#channel = new BroadcastChannel(this.#name);
	}

	/** Whether this tab edits the script now. Always, in a browser that can't keep it to one. */
	get held(): boolean {
		return this.#channel ? this.#release !== undefined : !this.#closed;
	}

	/** Takes the script for this tab, if no other tab has it. Says whether it did. */
	async claim(): Promise<boolean> {
		if (!this.#channel) return !this.#closed;
		return this.#request({ ifAvailable: true });
	}

	/** Takes the script from the tab that has it, once that tab has saved what it has. */
	async take(): Promise<void> {
		const channel = this.#channel;
		if (!channel || this.#closed) return;
		// Listening from the start, so a word from the other tab as it leaves isn't missed.
		let done!: () => void;
		const handedOver = new Promise<void>((resolve) => {
			done = () => {
				clearTimeout(timer);
				channel.removeEventListener('message', done);
				resolve();
			};
			// The other tab may never say, if it's stuck: this one goes ahead after a while.
			const timer = setTimeout(done, this.#options.handover);
			// The only thing ever said on the channel.
			channel.addEventListener('message', done);
		});
		const { held } = await navigator.locks.query();
		// Nobody has it now (the other tab closed meanwhile): taken as it's free, unless another tab
		// got in first since, when it's taken from that one (code review).
		if (!held?.some((lock) => lock.name === this.#name) && (await this.claim())) {
			done();
			return;
		}
		await this.#request({ steal: true });
		await handedOver;
	}

	/**
	 * Lets go of the script, as the tab leaves it, telling a tab waiting to take it that it can go
	 * ahead. Settles once the browser has let go of it.
	 */
	release(): Promise<void> {
		if (!this.#closed && (this.#release || this.#handingOver))
			this.#channel?.postMessage('handed-over');
		this.#closed = true;
		this.#release?.();
		this.#release = undefined;
		this.#channel?.close();
		return this.#requested.then(() => undefined);
	}

	#request(options: LockOptions): Promise<boolean> {
		return new Promise<boolean>((resolve) => {
			this.#requested = navigator.locks
				.request(this.#name, options, (lock) => {
					// Granted only once this tab had let go: it's let go again at once (code review).
					if (!lock || this.#closed) {
						resolve(false);
						return;
					}
					resolve(true);
					// Held until released.
					return new Promise<void>((done) => (this.#release = done));
				})
				.catch(() => {
					// Another tab took it: the only way the request fails once granted, which can't
					// happen once this tab has let go.
					this.#release = undefined;
					this.#handingOver = true;
					void this.#options
						.onlost()
						// Saved or not, the other tab is told: what couldn't be sent is on the device.
						.catch(() => undefined)
						.then(() => {
							this.#handingOver = false;
							// Unless this tab has left meanwhile, which said so as it went.
							if (!this.#closed) this.#channel!.postMessage('handed-over');
						});
				});
		});
	}
}
