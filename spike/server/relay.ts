// Spike 2.S: a throwaway relay server that passes changes between two writers.
// It models what a stateless serverless function could do: every request reads
// and appends to a shared log. Two models share it:
//   /pm/*  ProseMirror collab: the server orders steps; a push from a stale version is refused.
//   /y/*   Yjs: the server appends updates in any order; every copy merges them.
// Two ways to receive changes: polling (GET .../pull) or a held-open stream (GET .../stream, SSE).
// RTT (env, ms) adds a network delay to every request and stream event, half each way.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import * as Y from 'yjs';

const PORT = Number(process.env.PORT ?? 4319);
const RTT = Number(process.env.RTT ?? 0);
const half = () => new Promise((r) => setTimeout(r, RTT / 2));

type PmEntry = { step: unknown; clientID: string | number; user: string; at: number };
type YEntry = { update: string; user: string; client?: number; at: number };

let pm = { doc: null as unknown, log: [] as PmEntry[] };
let y = { log: [] as YEntry[] };
const streams = { pm: new Set<ServerResponse>(), y: new Set<ServerResponse>() };
const stats = {
	requests: 0,
	bytesIn: 0,
	bytesOut: 0,
	cpuMs: 0,
	refused: 0,
	byPath: {} as Record<string, number>
};

async function body(req: IncomingMessage) {
	const chunks: Buffer[] = [];
	for await (const c of req) chunks.push(c as Buffer);
	const raw = Buffer.concat(chunks);
	stats.bytesIn += raw.length;
	return raw.length ? JSON.parse(raw.toString('utf8')) : {};
}

async function send(res: ServerResponse, status: number, data: unknown) {
	const out = JSON.stringify(data);
	stats.bytesOut += Buffer.byteLength(out);
	await half();
	res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
	res.end(out);
}

function broadcast(kind: 'pm' | 'y', data: unknown) {
	const line = `data: ${JSON.stringify(data)}\n\n`;
	for (const s of streams[kind]) {
		stats.bytesOut += Buffer.byteLength(line);
		setTimeout(() => s.write(line), RTT / 2);
	}
}

const pmSince = (v: number) => {
	const entries = pm.log.slice(v);
	return {
		version: pm.log.length,
		steps: entries.map((e) => e.step),
		clientIDs: entries.map((e) => e.clientID)
	};
};
const ySince = (n: number) => ({
	next: y.log.length,
	updates: y.log.slice(n).map((e) => e.update)
});

async function handle(req: IncomingMessage, res: ServerResponse) {
	const url = new URL(req.url ?? '/', 'http://x');
	const path = url.pathname;
	stats.requests++;
	stats.byPath[path] = (stats.byPath[path] ?? 0) + 1;
	if (req.method === 'OPTIONS') {
		res.writeHead(204, {
			'access-control-allow-origin': '*',
			'access-control-allow-headers': 'content-type'
		});
		return res.end();
	}
	await half();
	const t0 = performance.now();
	try {
		if (path === '/reset') {
			const b = await body(req);
			pm = { doc: b.pmDoc ?? null, log: [] };
			y = { log: b.ySeed ? [{ update: b.ySeed, user: 'seed', at: Date.now() }] : [] };
			for (const k of ['requests', 'bytesIn', 'bytesOut', 'cpuMs', 'refused'] as const)
				stats[k] = 0;
			stats.byPath = {};
			return send(res, 200, { ok: true });
		}
		if (path === '/stats') {
			const merged = y.log.length
				? Y.mergeUpdates(y.log.map((e) => Buffer.from(e.update, 'base64')))
				: new Uint8Array();
			return send(res, 200, {
				...stats,
				pmSteps: pm.log.length,
				pmLogBytes: Buffer.byteLength(JSON.stringify(pm.log)),
				yUpdates: y.log.length,
				yLogBytes: y.log.reduce((n, e) => n + Buffer.from(e.update, 'base64').length, 0),
				yMergedBytes: merged.length
			});
		}
		if (path === '/log') {
			// Who made each change: per step (ProseMirror), or per Yjs client id (Yjs).
			const yClients: Record<number, string> = {};
			for (const e of y.log) if (e.client !== undefined) yClients[e.client] = e.user;
			return send(res, 200, {
				pm: pm.log.map((e) => ({ user: e.user, step: e.step })),
				pmDoc: pm.doc,
				yClients
			});
		}
		if (path === '/y/state') {
			const merged = y.log.length
				? Y.mergeUpdates(y.log.map((e) => Buffer.from(e.update, 'base64')))
				: new Uint8Array();
			return send(res, 200, { update: Buffer.from(merged).toString('base64') });
		}

		if (path === '/y/compare') {
			// Same content in two Yjs copies? Compare their plain-JSON views.
			const b = await body(req);
			const view = (u: string) => {
				const d = new Y.Doc();
				Y.applyUpdate(d, Buffer.from(u, 'base64'));
				return d.getXmlFragment('default').toJSON();
			};
			return send(res, 200, { equal: view(b.a) === view(b.b) });
		}

		// ProseMirror collab
		if (path === '/pm/doc') return send(res, 200, { doc: pm.doc, version: 0 });
		if (path === '/pm/push') {
			const b = await body(req);
			if (b.version !== pm.log.length) {
				stats.refused++;
				return send(res, 409, pmSince(b.version));
			}
			const at = Date.now();
			for (const step of b.steps) pm.log.push({ step, clientID: b.clientID, user: b.user, at });
			broadcast('pm', {
				version: pm.log.length,
				from: b.version,
				steps: b.steps,
				clientIDs: b.steps.map(() => b.clientID)
			});
			return send(res, 200, { version: pm.log.length });
		}
		if (path === '/pm/pull')
			return send(res, 200, pmSince(Number(url.searchParams.get('since') ?? 0)));

		// Yjs
		if (path === '/y/push') {
			const b = await body(req);
			const from = y.log.length;
			for (const update of b.updates as string[])
				y.log.push({ update, user: b.user, client: b.client, at: Date.now() });
			broadcast('y', { next: y.log.length, from, updates: b.updates });
			return send(res, 200, { next: y.log.length });
		}
		if (path === '/y/pull')
			return send(res, 200, ySince(Number(url.searchParams.get('since') ?? 0)));

		// Held-open stream (Server-Sent Events): first the backlog, then each change as it arrives.
		if (path === '/pm/stream' || path === '/y/stream') {
			const kind = path.startsWith('/pm') ? 'pm' : 'y';
			const since = Number(url.searchParams.get('since') ?? 0);
			res.writeHead(200, {
				'content-type': 'text/event-stream',
				'cache-control': 'no-store',
				'access-control-allow-origin': '*'
			});
			const first =
				kind === 'pm' ? { ...pmSince(since), from: since } : { ...ySince(since), from: since };
			res.write(`data: ${JSON.stringify(first)}\n\n`);
			streams[kind].add(res);
			req.on('close', () => streams[kind].delete(res));
			return;
		}
		return send(res, 404, { error: 'not found' });
	} finally {
		stats.cpuMs += performance.now() - t0;
	}
}

createServer((req, res) => {
	handle(req, res).catch((e) => {
		console.error(e);
		res.writeHead(500);
		res.end();
	});
}).listen(PORT, () => console.log(`relay on :${PORT}, RTT ${RTT} ms`));
