/* eslint-disable @typescript-eslint/no-explicit-any -- throwaway spike code (2.S): tests drive the page through untyped window hooks */
// Spike 2.S: two writers, each in their own browser profile, editing one 150-page script.
// MODEL=pm|y  TRANSPORT=sse|poll  POLL=ms  RTT=ms (network delay added by the relay)

import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const MODEL = process.env.MODEL ?? 'pm';
const TRANSPORT = process.env.TRANSPORT ?? 'sse';
const POLL = process.env.POLL ?? '1000';
const BATCH = process.env.BATCH ?? '0';
const PAGES = Number(process.env.PAGES ?? 150);
const RELAY = 'http://localhost:4319';
const SEED = Number(process.env.SEED ?? 0);
// NOUNDO=1 leaves undo out of the random edits (to isolate a Yjs problem).
const OFFLINE_KINDS = process.env.NOUNDO
	? ['insert', 'insert', 'insert', 'insert', 'delete', 'split', 'join', 'type', 'mark']
	: undefined;
const results: Record<string, unknown> = {
	model: MODEL,
	transport: TRANSPORT,
	poll: POLL,
	batch: BATCH,
	rtt: process.env.RTT ?? '0',
	pages: PAGES
};

type W = Page;
const call = <T>(p: W, fn: string, ...args: unknown[]) =>
	p.evaluate(([f, a]) => (window as any).__collab[f as string](...(a as unknown[])), [
		fn,
		args
	] as const) as Promise<T>;

// Close each test's browser profiles afterwards: their held-open streams otherwise use up
// the browser's six connections per server (WebKit shares them across profiles) and stall later tests.
const contexts: BrowserContext[] = [];
test.afterEach(async () => {
	await Promise.all(contexts.splice(0).map((c) => c.close()));
});

async function open(browser: Browser, user: string) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
	contexts.push(context);
	const page = await context.newPage();
	await page.goto(
		`/?model=${MODEL}&transport=${TRANSPORT}&poll=${POLL}&batch=${BATCH}&user=${user}&relay=${RELAY}&ymerge=${process.env.YMERGE ?? '1'}&ygc=${process.env.YGC ?? '1'}`
	);
	await page.waitForSelector('body[data-ready]', { state: 'attached' });
	return page;
}

async function twoWriters(browser: Browser) {
	const a = await open(browser, 'A');
	await call(a, 'seed', PAGES);
	const b = await open(browser, 'B');
	const loadA = await call(a, 'connect');
	const loadB = await call(b, 'connect');
	return { a, b, load: [loadA, loadB] };
}

async function serverHead() {
	const s = await (await fetch(`${RELAY}/stats`)).json();
	return MODEL === 'pm' ? s.pmSteps : s.yUpdates;
}

/** Wait until neither writer has unsent changes and both have caught up with the server. */
async function settle(a: W, b: W, timeout = 120_000) {
	const end = Date.now() + timeout;
	let stable = 0;
	let last: unknown;
	while (Date.now() < end) {
		const head = await serverHead();
		const [pa, pb, va, vb] = await Promise.all([
			call(a, 'pending'),
			call(b, 'pending'),
			call(a, 'position'),
			call(b, 'position')
		]);
		last = {
			head,
			pendingA: pa,
			pendingB: pb,
			positionA: va,
			positionB: vb,
			countersA: await call(a, 'counters'),
			countersB: await call(b, 'counters')
		};
		if (!pa && !pb && va === head && vb === head) {
			if (++stable >= 3) return;
		} else stable = 0;
		await new Promise((r) => setTimeout(r, 250));
	}
	throw new Error(`writers did not settle: ${JSON.stringify(last)}`);
}

/** Yjs: are the two Yjs copies the same, and does each editor show its copy faithfully? */
async function yDiagnosis(a: W, b: W) {
	type M = { differ: number; first: unknown[]; yCanon: string; stateVector: string };
	const [ma, mb] = await Promise.all([call<M>(a, 'yMatches'), call<M>(b, 'yMatches')]);
	if (ma.yCanon !== mb.yCanon) {
		mkdirSync('results/debug', { recursive: true });
		writeFileSync('results/debug/a.b64', await call<string>(a, 'yState'));
		writeFileSync('results/debug/b.b64', await call<string>(b, 'yState'));
		writeFileSync(
			'results/debug/server.b64',
			(await (await fetch(`${RELAY}/y/state`)).json()).update
		);
	}
	return {
		ySameUpdates: ma.stateVector === mb.stateVector,
		yCopiesEqual: ma.yCanon === mb.yCanon,
		editorADiffersFromItsYCopy: ma.differ,
		editorBDiffersFromItsYCopy: mb.differ,
		firstA: ma.first,
		firstB: mb.first
	};
}

const q = (a: number[], p: number) => {
	const s = [...a].sort((x, y) => x - y);
	return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0;
};

test.afterAll(({ browserName }) => {
	mkdirSync('results', { recursive: true });
	const name = `${MODEL}-${TRANSPORT}${TRANSPORT === 'poll' ? POLL : ''}${BATCH !== '0' ? '-batch' + BATCH : ''}-rtt${process.env.RTT ?? 0}-${browserName}`;
	// A failed test restarts the worker, so merge with what earlier workers in this run saved.
	const file = `results/${name}.json`;
	const earlier = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
	writeFileSync(file, JSON.stringify({ ...earlier, ...results }, null, 2));
	console.log(name, JSON.stringify(results));
});

test('both copies end up identical after concurrent random edits', async ({ browser }) => {
	const { a, b, load } = await twoWriters(browser);
	results.load = load;
	const runs = [];
	for (const seed of [1, 2, 3]) {
		const hot: [number, number] = [200 * seed, 200 * seed + 2];
		const [ea, eb] = await Promise.all([
			call<{ kinds: object }>(a, 'randomEdits', 300, seed * 10 + 1, {
				tag: 'A',
				hot,
				focus: 0.5,
				gapMs: 15
			}),
			call<{ kinds: object }>(b, 'randomEdits', 300, seed * 10 + 2, {
				tag: 'B',
				hot,
				focus: 0.5,
				gapMs: 15
			})
		]);
		await settle(a, b);
		const [ja, jb] = await Promise.all([call(a, 'docJSON'), call(b, 'docJSON')]);
		const identical = JSON.stringify(ja) === JSON.stringify(jb);
		runs.push({
			seed,
			identical,
			kindsA: ea.kinds,
			kindsB: eb.kinds,
			...(MODEL === 'y' ? await yDiagnosis(a, b) : {})
		});
		results.converge = { runs };
		expect.soft(ja).toEqual(jb);
	}
	results.attribution = await call(a, 'attribution');
	results.converge = {
		runs,
		countersA: await call(a, 'counters'),
		countersB: await call(b, 'counters')
	};
});

test('a change shows in the other browser within 1 second (95th percentile)', async ({
	browser
}) => {
	const { a, b } = await twoWriters(browser);
	await call(b, 'watch', true);
	const N = 60;
	for (let i = 0; i < N; i++) {
		await call(a, 'insertToken', (i * 0.37) % 1, `A${9000 + i}x`);
		await a.waitForTimeout(400 + Math.random() * 200);
	}
	await settle(a, b);
	const { sentAt } = await call<{ sentAt: Record<string, number> }>(a, 'times');
	const { seenAt } = await call<{ seenAt: Record<string, number> }>(b, 'times');
	const ms = Object.keys(sentAt).map((t) => seenAt[t] - sentAt[t]);
	const missing = ms.filter((m) => Number.isNaN(m)).length;
	const lat = ms.filter((m) => !Number.isNaN(m));
	results.latency = { n: lat.length, missing, p50: q(lat, 0.5), p95: q(lat, 0.95), max: q(lat, 1) };
	expect(missing).toBe(0);
});

test('typing stays fast while the other writer is changing the script', async ({ browser }) => {
	const { a, b } = await twoWriters(browser);
	const text = 'She waits by the door, keys in hand. Nobody comes. ';
	// B keeps editing elsewhere: about 10 changes a second, far more than a person makes.
	const background = call(b, 'randomEdits', 200, 77, {
		tag: 'B',
		kinds: ['insert', 'insert', 'delete', 'mark', 'split'],
		gapMs: 100
	});
	const typing: Record<string, unknown> = {};
	for (const [name, f] of [
		['start', 0.02],
		['middle', 0.5],
		['end', 0.98]
	] as const) {
		await call(a, 'cursorAt', f);
		await call(a, 'resetTyping');
		await a.keyboard.type(text + text.slice(0, 49), { delay: 30 });
		await a.keyboard.press('Enter');
		await a.keyboard.type('MAREN', { delay: 30 });
		await a.keyboard.press('Enter');
		await a.keyboard.type('Not tonight.', { delay: 30 });
		await a.waitForTimeout(300);
		typing[name] = await call(a, 'typing');
	}
	await background;
	await settle(a, b);
	const [ja, jb] = await Promise.all([call(a, 'docJSON'), call(b, 'docJSON')]);
	results.typing = {
		...typing,
		incomingChanges: (await call<Record<string, number>>(a, 'counters')).received,
		breaksDuring: await call(a, 'breakCheck'),
		breaksAfter: await call(a, 'breaksMatch'),
		identical: JSON.stringify(ja) === JSON.stringify(jb)
	};
	expect(ja).toEqual(jb);
});

test('offline on both sides, including the same paragraph, then merge', async ({ browser }) => {
	const { a, b } = await twoWriters(browser);
	await Promise.all([call(a, 'setOnline', false), call(b, 'setOnline', false)]);
	const hot: [number, number] = [500, 503];
	// About 30 minutes of writing each, compressed: 1,500 edits, half in the same 4 elements.
	const [ra, rb] = await Promise.all([
		call<{ tokens: string[] }>(a, 'randomEdits', 1500, SEED * 2 + 5, {
			tag: 'A',
			hot,
			focus: 0.5,
			kinds: OFFLINE_KINDS
		}),
		call<{ tokens: string[] }>(b, 'randomEdits', 1500, SEED * 2 + 6, {
			tag: 'B',
			hot,
			focus: 0.5,
			kinds: OFFLINE_KINDS
		})
	]);
	await Promise.all([call(a, 'setOnline', true), call(b, 'setOnline', true)]);
	await settle(a, b);
	const [ja, jb] = await Promise.all([call(a, 'docJSON'), call(b, 'docJSON')]);
	const identical = JSON.stringify(ja) === JSON.stringify(jb);
	results.offlineRandom = {
		editsEach: 1500,
		tokensA: ra.tokens.length,
		tokensB: rb.tokens.length,
		identical,
		...(MODEL === 'y' ? await yDiagnosis(a, b) : {})
	};
	expect(ja).toEqual(jb);
});

// A only adds (typing, styling, element types, splits); B, in the same 10 elements, first
// removes something (one kind per run), then types. Which of A's words survive the merge?
for (const removal of ['delete', 'join', 'deleteElement'] as const)
	test(`offline: what survives when the other writer removes around it (${removal})`, async ({
		browser
	}) => {
		const { a, b } = await twoWriters(browser);
		await Promise.all([call(a, 'setOnline', false), call(b, 'setOnline', false)]);
		const hot: [number, number] = [300, 309];
		const ra = await call<{ tokens: string[] }>(a, 'randomEdits', 400, 8, {
			tag: 'A',
			hot,
			focus: 1,
			kinds: ['insert', 'insert', 'mark', 'type', 'split']
		});
		const rb0 = await call<{ kinds: Record<string, number> }>(
			b,
			'randomEdits',
			removal === 'delete' ? 60 : 6,
			9,
			{ tag: 'B', hot, focus: 1, kinds: [removal] }
		);
		const rb = await call<{ tokens: string[] }>(b, 'randomEdits', 100, 10, {
			tag: 'B',
			hot,
			focus: 1,
			kinds: ['insert']
		});
		await Promise.all([call(a, 'setOnline', true), call(b, 'setOnline', true)]);
		await settle(a, b);
		const [ja, jb] = await Promise.all([call(a, 'docJSON'), call(b, 'docJSON')]);
		// Joined without separators, so a word an element split cut in two still counts.
		const text = await call<string>(a, 'joined');
		const lostA = ra.tokens.filter((t) => !text.includes(t));
		const lostB = rb.tokens.filter((t) => !text.includes(t));
		results[`offlineLoss-${removal}`] = {
			identical: JSON.stringify(ja) === JSON.stringify(jb),
			bRemovals: rb0.kinds,
			typedA: ra.tokens.length,
			lostA: lostA.length,
			typedB: rb.tokens.length,
			lostB: lostB.length,
			attribution: await call(a, 'attribution')
		};
		expect(ja).toEqual(jb);
	});

// "nearby": both type in the same 40 elements. "inside each other's words": both type in
// the same two short elements, so each often types inside the other's fresh words.
for (const [label, hot] of [
	['nearby', [100, 140]],
	['inside each other’s words', [100, 101]]
] as const)
	test(`undo in one browser undoes only that writer’s changes (${label})`, async ({ browser }) => {
		const { a, b } = await twoWriters(browser);
		const key = label === 'nearby' ? 'undo' : 'undoNested';
		for (let round = 0; round < 10; round++) {
			await call(a, 'randomEdits', 3, 100 + round, {
				tag: 'A',
				hot: [...hot],
				focus: 1,
				kinds: ['insert'],
				anywhere: key === 'undoNested'
			});
			await a.waitForTimeout(600); // a pause, so each round is its own undo step
			await call(b, 'randomEdits', 3, 200 + round, {
				tag: 'B',
				hot: [...hot],
				focus: 1,
				kinds: ['insert'],
				anywhere: key === 'undoNested'
			});
			await b.waitForTimeout(600);
		}
		await settle(a, b);
		const before = await call<string>(a, 'text');
		const tokA = before.match(/\bA\d+x\b/g) ?? [];
		const tokB = before.match(/\bB\d+x\b/g) ?? [];
		for (let i = 0; i < 40; i++) await call(a, 'undo');
		await settle(a, b);
		const after = await call<string>(b, 'text');
		const leftA = tokA.filter((t) => after.includes(t)).length;
		const keptB = tokB.filter((t) => after.includes(t)).length;
		for (let i = 0; i < 40; i++) await call(a, 'redo');
		await settle(a, b);
		const redone = await call<string>(b, 'text');
		const sample = (t: string) =>
			t
				.split('\n')
				.filter((l) => /\b[AB]\d+x\b/.test(l))
				.slice(0, 3);
		results[key + 'Sample'] = { before: sample(before), afterUndo: sample(after) };
		results[key] = {
			tokensA: tokA.length,
			tokensB: tokB.length,
			aLeftAfterUndo: leftA,
			bKeptAfterUndo: keptB,
			aBackAfterRedo: tokA.filter((t) => redone.includes(t)).length
		};
		expect(leftA).toBe(0);
		expect(keptB).toBe(tokB.length);
	});

test('a minute of writing together: requests and data', async ({ browser }) => {
	const { a, b } = await twoWriters(browser);
	await fetch(`${RELAY}/stats`); // warm
	const before = await (await fetch(`${RELAY}/stats`)).json();
	const t0 = Date.now();
	// Each writer types in bursts at about 60 words a minute, with pauses, in different scenes.
	const write = async (p: W, f: number) => {
		await call(p, 'cursorAt', f);
		for (let burst = 0; burst < 4; burst++) {
			await p.keyboard.type('The rain keeps on. She does not look up from the map. ', {
				delay: 180
			});
			await p.waitForTimeout(5000);
		}
	};
	await Promise.all([write(a, 0.3), write(b, 0.6)]);
	await settle(a, b);
	const after = await (await fetch(`${RELAY}/stats`)).json();
	const seconds = (Date.now() - t0) / 1000;
	const perHour = (n: number) => Math.round((n / seconds) * 3600);
	results.session = {
		seconds: Math.round(seconds),
		requests: after.requests - before.requests - 1,
		requestsPerHour: perHour(after.requests - before.requests - 1),
		byPath: after.byPath,
		kbInPerHour: perHour((after.bytesIn - before.bytesIn) / 1024),
		kbOutPerHour: perHour((after.bytesOut - before.bytesOut) / 1024),
		serverCpuMsPerHour: perHour(after.cpuMs - before.cpuMs),
		storedLogKb: Math.round((MODEL === 'pm' ? after.pmLogBytes : after.yLogBytes) / 1024),
		yMergedKb: Math.round(after.yMergedBytes / 1024)
	};
});
