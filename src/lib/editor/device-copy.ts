// The copy of a script's unsent changes kept on the device (story 2.6), in the browser's IndexedDB,
// one per writer and project. It's kept while changes can't reach the server (offline, the sign-in
// has ended, or the server can't take them), so they survive leaving the page or signing in again,
// and the editor is rebuilt from it when the script is next opened here. It's forgotten once the
// server has every change, and for a project the writer is no longer on (threat T14). Story 2.7
// keeps every change here before it's sent.
import type { ScriptType } from '../script-type-schema.ts';
import type { Unsent } from './saving.ts';
import { applySteps, scriptFromJSON } from './script-doc.ts';

const DATABASE = 'cold-open';
const STORE = 'unsent';

/** A device copy, with whose it is and which project it's for. */
export interface DeviceCopy extends Unsent {
	userId: string;
	projectId: string;
}

let opened: Promise<IDBDatabase> | undefined;

/** The device's database, opened once. */
function database(): Promise<IDBDatabase> {
	opened ??= new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open(DATABASE, 1);
		request.onupgradeneeded = () =>
			request.result.createObjectStore(STORE, { keyPath: ['userId', 'projectId'] });
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	}).catch((error: unknown) => {
		// Tried again next time: the browser may have been busy, or the writer may have made room.
		opened = undefined;
		throw error;
	});
	return opened;
}

/** Runs a request on the store, and gives its result once the change is written. */
async function run<T>(
	mode: IDBTransactionMode,
	request: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
	const db = await database();
	return new Promise<T>((resolve, reject) => {
		const transaction = db.transaction(STORE, mode);
		const result = request(transaction.objectStore(STORE));
		transaction.oncomplete = () => resolve(result.result);
		transaction.onerror = transaction.onabort = () => reject(transaction.error);
	});
}

/** Keeps a project's unsent changes on the device. Says whether it worked. */
export async function keepCopy(copy: DeviceCopy): Promise<boolean> {
	try {
		await run('readwrite', (store) => store.put(copy));
		return true;
	} catch {
		return false;
	}
}

/**
 * The writer's unsent changes to a project kept on this device, if there are any. A copy in
 * another shape, as an older version of the app could have kept, is passed over.
 */
export async function readCopy(userId: string, projectId: string): Promise<DeviceCopy | undefined> {
	try {
		const copy = await run(
			'readonly',
			(store) => store.get([userId, projectId]) as IDBRequest<DeviceCopy | undefined>
		);
		return copy &&
			typeof copy.doc === 'string' &&
			Array.isArray(copy.steps) &&
			(copy.merged === undefined || isMerged(copy.merged)) &&
			(copy.saved === undefined ||
				(Number.isInteger(copy.saved) && copy.saved >= 0 && copy.saved <= copy.steps.length))
			? copy
			: undefined;
	} catch {
		return undefined;
	}
}

/** Whether a merge kept with a copy reads as one: a list of the text it lost. */
function isMerged(merged: unknown): boolean {
	const lost = (merged as { lost?: unknown } | null)?.lost;
	return Array.isArray(lost) && lost.every((piece) => typeof piece === 'string');
}

/**
 * Forgets the writer's unsent changes to a project. Given an editor's id, only if the copy is that
 * editor's: another tab may have kept its own since, as it gave up the script to this one (code
 * review). Says whether it worked.
 */
export async function forgetCopy(
	userId: string,
	projectId: string,
	clientID?: string
): Promise<boolean> {
	const key = [userId, projectId];
	try {
		await run('readwrite', (store): IDBRequest => {
			if (clientID === undefined) return store.delete(key);
			// Read and forgotten in one transaction, so nothing can be kept in between.
			const kept = store.get(key);
			kept.onsuccess = () => {
				if ((kept.result as DeviceCopy | undefined)?.clientID === clientID) store.delete(key);
			};
			return kept;
		});
		return true;
	} catch {
		return false;
	}
}

/**
 * Forgets the writer's copies of projects they're no longer on (threat T14), given the projects
 * they are on. Other writers' copies on a shared device are left alone. Says how many it forgot.
 */
export async function forgetOtherCopies(
	userId: string,
	projectIds: readonly string[]
): Promise<number> {
	const keep = new Set(projectIds);
	try {
		const keys = await run('readonly', (store) =>
			store.getAllKeys(IDBKeyRange.bound([userId, ''], [userId, '\uffff']))
		);
		const gone = (keys as [string, string][]).filter(([, projectId]) => !keep.has(projectId));
		await Promise.all(gone.map(([, projectId]) => forgetCopy(userId, projectId)));
		return gone.length;
	} catch {
		return 0;
	}
}

/**
 * Whether the editor can be rebuilt from a copy: its script reads as one of the type's, and its
 * changes apply to it. One that can't, perhaps kept by an older version of the app or only partly
 * written, is passed over, and the script opens as saved (code review, story 2.6). Neither is
 * checked against the type's rules: the copy was made in an editor that keeps them.
 */
export function canRebuild(type: ScriptType, copy: Unsent): boolean {
	try {
		applySteps(type, scriptFromJSON(type, JSON.parse(copy.doc), false), copy.steps, false);
		return true;
	} catch {
		return false;
	}
}
