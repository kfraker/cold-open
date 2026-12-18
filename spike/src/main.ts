/* eslint-disable @typescript-eslint/no-explicit-any -- throwaway spike code (2.S): tests drive the page through untyped window hooks */
// Spike 2.S: one writer's browser. The Playwright tests open two of these and drive
// them through window.__collab. URL: ?model=pm|y&transport=poll|sse&poll=ms&user=A

import '@fontsource/courier-prime/400.css';
import './style.css';
import { getSchema, type Editor } from '@tiptap/core';
import * as Y from 'yjs';
import {
	prosemirrorJSONToYDoc,
	yXmlFragmentToProsemirrorJSON,
	ySyncPluginKey
} from '@tiptap/y-tiptap';
import { BASE, createEditor, pagesKey, recomputeBreaks, toDocJSON } from './editor';
import { paginate } from './layout';
import { sampleScript } from './sample';
import { loadPmDoc, pmExtensions, pmSync } from './collab-pm';
import { loadYDoc, yExtensions, ySync } from './collab-y';
import { attribution } from './attribution';
import { applyEdit, pickKind, rng, type EditOptions } from './edits';
import { toBase64, type Sync, type SyncOptions } from './sync';

const params = new URLSearchParams(location.search);
const model = (params.get('model') ?? 'pm') as 'pm' | 'y';
const opts: SyncOptions = {
	relay: params.get('relay') ?? 'http://localhost:4319',
	user: params.get('user') ?? 'A',
	transport: (params.get('transport') ?? 'sse') as 'poll' | 'sse',
	pollMs: Number(params.get('poll') ?? 1000),
	batchMs: Number(params.get('batch') ?? 0)
};

let editor: Editor | null = null;
let sync: Sync | null = null;
const now = () => performance.timeOrigin + performance.now();
const afterPaint = (f: () => void) => requestAnimationFrame(() => setTimeout(f, 0));

// Typing latency: keystroke to next paint (as in spike 0.S).
const latencies: number[] = [];
document.addEventListener(
	'keydown',
	() => {
		const t0 = performance.now();
		afterPaint(() => latencies.push(performance.now() - t0));
	},
	true
);

// Change latency: when each token typed by the other writer first shows here.
const sentAt: Record<string, number> = {};
const seenAt: Record<string, number> = {};
let watching = false;
const TOKEN = /\b[AB]\d+x\b/g;
// Elements joined by line breaks, so a token at the end of one element can't run into the next.
const plain = (ed: Editor) => ed.state.doc.textBetween(0, ed.state.doc.content.size, '\n');

// Page breaks: count incoming changes after which the breaks on screen were wrong.
const breakCheck = { remote: 0, missing: 0 };

async function seed(pages: number) {
	const json = toDocJSON(sampleScript(pages));
	const ydoc = prosemirrorJSONToYDoc(getSchema(BASE), json, 'default');
	await fetch(`${opts.relay}/reset`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ pmDoc: json, ySeed: toBase64(Y.encodeStateAsUpdate(ydoc)) })
	});
}

async function connect() {
	await document.fonts.ready;
	const mount = document.getElementById('editor')!;
	const t0 = performance.now();
	if (model === 'pm') {
		const doc = await loadPmDoc(opts.relay);
		editor = createEditor(
			mount,
			doc,
			pmExtensions(`${opts.user}-${Math.random().toString(36).slice(2, 8)}`)
		);
		sync = pmSync(editor, opts);
	} else {
		const { ydoc, next } = await loadYDoc(opts.relay);
		editor = createEditor(mount, undefined, yExtensions(ydoc));
		sync = ySync(editor, ydoc, next, opts);
		(window as any).__ydoc = ydoc;
	}
	editor.on('transaction', ({ transaction: tr }) => {
		const remote = tr.getMeta('remote') || tr.getMeta(ySyncPluginKey)?.isChangeOrigin;
		if (!remote || !tr.docChanged) return;
		breakCheck.remote++;
		const shown = pagesKey.getState(editor!.state)?.deco.find().length ?? 0;
		const expected = (pagesKey.getState(editor!.state)?.pages ?? 1) - 1;
		if (Math.abs(shown - expected) > 1) breakCheck.missing++;
		if (watching) {
			const text = plain(editor!);
			const found = text.match(TOKEN) ?? [];
			const fresh = found.filter((t) => !(t in seenAt));
			if (fresh.length)
				afterPaint(() => {
					const t = now();
					for (const tok of fresh) seenAt[tok] ??= t;
				});
		}
	});
	await new Promise((r) => afterPaint(() => r(null)));
	return { model, elements: editor.state.doc.childCount, loadMs: performance.now() - t0 };
}

/** Insert a token near a fraction of the script and note when it was sent. */
function insertToken(fraction: number, token: string) {
	const ed = editor!;
	const target = Math.floor(ed.state.doc.childCount * fraction);
	let pos = 1;
	for (let i = 0; i < target; i++) pos += ed.state.doc.child(i).nodeSize;
	pos += ed.state.doc.child(target).content.size;
	sentAt[token] = now();
	ed.view.dispatch(ed.state.tr.insertText(` ${token}`, pos));
}

/** Make n random edits, `gapMs` apart (0 = all at once). Returns the tokens inserted. */
async function randomEdits(n: number, seedValue: number, o: EditOptions & { gapMs?: number }) {
	const r = rng(seedValue);
	const tokens: string[] = [];
	const kinds: Record<string, number> = {};
	for (let i = 0; i < n; i++) {
		const kind = pickKind(r, o);
		kinds[kind] = (kinds[kind] ?? 0) + 1;
		if (kind === 'undo') sync!.undo();
		else {
			const t = applyEdit(editor!, kind, r, o);
			if (t) tokens.push(t);
		}
		if (o.gapMs) await new Promise((res) => setTimeout(res, o.gapMs));
	}
	return { tokens, kinds };
}

/** Put the cursor at the end of the dialogue element nearest a fraction of the script. */
function cursorAt(fraction: number) {
	const ed = editor!;
	const target = Math.floor(ed.state.doc.childCount * fraction);
	let found = -1;
	let idx = 0;
	ed.state.doc.forEach((node, offset) => {
		if (found === -1 && idx >= target && node.attrs.type === 'dialogue')
			found = offset + node.nodeSize - 1;
		idx++;
	});
	ed.chain().focus().setTextSelection(found).scrollIntoView().run();
}

/** Same content, same JSON: sorted keys, no empty content arrays, adjacent same-mark text merged. */
function canon(node: any): any {
	if (Array.isArray(node)) {
		const out: any[] = [];
		for (const n of node.map(canon)) {
			const prev = out[out.length - 1];
			if (
				prev &&
				n.type === 'text' &&
				prev.type === 'text' &&
				JSON.stringify(prev.marks) === JSON.stringify(n.marks)
			)
				prev.text += n.text;
			else out.push(n);
		}
		return out;
	}
	if (node && typeof node === 'object') {
		const out: any = {};
		for (const k of Object.keys(node).sort()) {
			if (k === 'content' && Array.isArray(node[k]) && node[k].length === 0) continue;
			if (k === 'marks')
				out[k] = [...node[k]].map(canon).sort((x: any, y: any) => (x.type < y.type ? -1 : 1));
			else out[k] = canon(node[k]);
		}
		return out;
	}
	return node;
}

function quantile(a: number[], p: number) {
	if (!a.length) return 0;
	const s = [...a].sort((x, y) => x - y);
	return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

/** Do the page breaks on screen match a fresh run of the layout engine? */
function breaksMatch() {
	const ed = editor!;
	recomputeBreaks(ed);
	const els: { type: any; text: string }[] = [];
	ed.state.doc.forEach((n) => els.push({ type: n.attrs.type, text: n.textContent }));
	const fresh = paginate(els);
	const state = pagesKey.getState(ed.state)!;
	return { pages: fresh.pages, shown: state.deco.find().length, expected: fresh.breaks.length };
}

Object.assign(window, {
	__collab: {
		seed,
		connect,
		insertToken,
		randomEdits,
		cursorAt,
		setOnline: (on: boolean) => sync!.setOnline(on),
		pending: () => sync!.pending(),
		position: () => sync!.position(),
		counters: () => sync!.counters,
		undo: () => sync!.undo(),
		redo: () => sync!.redo(),
		watch: (on: boolean) => (watching = on),
		times: () => ({ sentAt, seenAt }),
		docJSON: () => editor!.getJSON(),
		text: () => plain(editor!),
		joined: () => editor!.state.doc.textContent,
		/** Yjs only: does the editor show exactly what the Yjs copy holds? */
		yMatches: () => {
			const ydoc = (window as any).__ydoc as Y.Doc | undefined;
			if (!ydoc) return null;
			const a = canon(yXmlFragmentToProsemirrorJSON(ydoc.getXmlFragment('default'))).content ?? [];
			const b = canon(editor!.getJSON()).content ?? [];
			const diffs: unknown[] = [];
			for (let i = 0; i < Math.max(a.length, b.length); i++)
				if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) diffs.push({ i, y: a[i], editor: b[i] });
			return {
				differ: diffs.length,
				first: diffs.slice(0, 2),
				yCanon: JSON.stringify(a),
				stateVector: toBase64(Y.encodeStateVector(ydoc))
			};
		},
		yState: () => toBase64(Y.encodeStateAsUpdate((window as any).__ydoc)),
		breakCheck: () => ({ ...breakCheck }),
		breaksMatch,
		attribution: () => attribution(editor!, opts.relay, (window as any).__ydoc),
		resetTyping: () => (latencies.length = 0),
		typing: () => ({
			keystrokes: latencies.length,
			p50: quantile(latencies, 0.5),
			p95: quantile(latencies, 0.95),
			max: quantile(latencies, 1)
		})
	}
});
document.body.dataset.ready = 'true';
