// Spike 2.S: what both co-editing models offer the test harness.

export type SyncOptions = {
	relay: string;
	user: string;
	transport: 'poll' | 'sse';
	pollMs: number;
	/** Wait this long after a local change before sending, so keystrokes go together (0 = at once). */
	batchMs: number;
};

export type Sync = {
	counters: Record<string, number>;
	setOnline(on: boolean): void;
	/** True while this browser has changes the server hasn't confirmed. */
	pending(): boolean;
	/** How far through the server's log this browser is. */
	position(): number;
	undo(): boolean;
	redo(): boolean;
	destroy(): void;
};

export const toBase64 = (u: Uint8Array) => {
	let s = '';
	for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
	return btoa(s);
};
export const fromBase64 = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

/** Call `push` once, `ms` after the first call (or straight away when ms is 0). */
export function batched(push: () => void, ms: number) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	return () => {
		if (!ms) return push();
		timer ??= setTimeout(() => {
			timer = undefined;
			push();
		}, ms);
	};
}
