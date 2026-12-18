/* eslint-disable @typescript-eslint/no-explicit-any -- throwaway spike code (2.S): tests drive the page through untyped window hooks */
// Spike 2.S: list the items of the element that differs, in each copy, with their origins.
import { readFileSync } from 'node:fs';
import * as Y from 'yjs';
const load = (f: string) => {
	const d = new Y.Doc({ gc: false });
	Y.applyUpdate(d, Buffer.from(readFileSync(f, 'utf8'), 'base64'));
	return d;
};
const idx = Number(process.argv[2]);
const id = (i: Y.ID | null) => (i ? `${i.client % 1000}:${i.clock}` : '-');
for (const n of ['a', 'b']) {
	const d = load(`results/debug/${n}.b64`);
	const el = d.getXmlFragment('default').get(idx) as Y.XmlElement;
	const t = el.get(0) as unknown as Y.XmlText;
	const rows: string[] = [];
	for (let it = (t as any)._start as Y.Item | null; it; it = it.right) {
		const c: any = it.content;
		const txt = c.str ?? (c.key ? `{${c.key}=${JSON.stringify(c.value)}}` : c.constructor.name);
		rows.push(
			`${it.deleted ? 'x' : ' '} ${id(it.id)} o=${id(it.origin)} r=${id(it.rightOrigin)} ${JSON.stringify(txt)}`
		);
	}
	console.log(`== ${n} element ${idx} (${el.toString().slice(0, 80)})`);
	console.log(rows.filter((r) => !r.startsWith('x')).join('\n'));
}
