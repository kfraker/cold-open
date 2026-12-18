// Spike 2.S: compare two Yjs states saved by a failed test.
import { readFileSync } from 'node:fs';
import * as Y from 'yjs';
const load = (f: string) => {
	const d = new Y.Doc();
	Y.applyUpdate(d, Buffer.from(readFileSync(f, 'utf8'), 'base64'));
	return d;
};
const [a, b, s] = ['a', 'b', 'server'].map((n) => load(`results/debug/${n}.b64`));
console.log(
	'snapshots equal a/b:',
	Y.equalSnapshots(Y.snapshot(a), Y.snapshot(b)),
	' a/server:',
	Y.equalSnapshots(Y.snapshot(a), Y.snapshot(s)),
	' b/server:',
	Y.equalSnapshots(Y.snapshot(b), Y.snapshot(s))
);
const ja = a
	.getXmlFragment('default')
	.toArray()
	.map((x) => x.toString());
const jb = b
	.getXmlFragment('default')
	.toArray()
	.map((x) => x.toString());
const js = s
	.getXmlFragment('default')
	.toArray()
	.map((x) => x.toString());
let n = 0;
for (let i = 0; i < Math.max(ja.length, jb.length); i++)
	if (ja[i] !== jb[i] && n++ < 3) console.log(i, '\nA:', ja[i], '\nB:', jb[i], '\nS:', js[i]);
console.log(
	'differing elements',
	ja.filter((x, i) => x !== jb[i]).length,
	'a=server',
	ja.every((x, i) => x === js[i]),
	'b=server',
	jb.every((x, i) => x === js[i])
);
