/* eslint-disable @typescript-eslint/no-explicit-any -- throwaway spike code (2.S): tests drive the page through untyped window hooks */
// Spike 2.S: can each model say which writer typed each piece of text (for compare, 7.3)?
// Returns every token in the current script with the writer the model credits it to.

import type { Editor } from '@tiptap/core';
import { Node as PMNode } from '@tiptap/pm/model';
import { Step } from '@tiptap/pm/transform';
import { ChangeSet } from '@tiptap/pm/changeset';
import * as Y from 'yjs';

const TOKEN = /\b([AB])\d+x\b/g;

type Log = {
	pm: { user: string; step: unknown }[];
	pmDoc: object;
	yClients: Record<string, string>;
};

/** ProseMirror: replay the server's steps from the starting script, tagging each with its writer. */
function pmAuthors(editor: Editor, log: Log) {
	const schema = editor.schema;
	let doc = PMNode.fromJSON(schema, log.pmDoc);
	// When two writers' changes touch, credit both (each name once).
	const both = (a: string, b: string) =>
		[...new Set([...a.split('+'), ...b.split('+')])].sort().join('+');
	let set = ChangeSet.create<string>(doc, both);
	for (const { user, step } of log.pm) {
		const s = Step.fromJSON(schema, step);
		const result = s.apply(doc);
		if (!result.doc) throw new Error(`step failed: ${result.failed}`);
		doc = result.doc;
		set = set.addSteps(doc, [s.getMap()], user);
	}
	const credited: { token: string; writer: string }[] = [];
	for (const change of set.changes) {
		let pos = change.fromB;
		for (const span of change.inserted) {
			const text = doc.textBetween(pos, pos + span.length, '\n');
			for (const m of text.matchAll(TOKEN)) credited.push({ token: m[0], writer: span.data });
			pos += span.length;
		}
	}
	return credited;
}

/** Yjs: every character remembers the client that typed it; the server knows each client's writer. */
function yAuthors(ydoc: Y.Doc, log: Log) {
	const credited: { token: string; writer: string }[] = [];
	const walk = (type: Y.AbstractType<any>) => {
		let text = '';
		const who: string[] = [];
		for (let item = type._start; item; item = item.right) {
			if (item.deleted) continue;
			const c = item.content;
			if (c instanceof Y.ContentString) {
				text += c.str;
				for (let i = 0; i < c.str.length; i++) who.push(log.yClients[item.id.client] ?? 'seed');
			} else if (c instanceof Y.ContentType) walk(c.type);
		}
		for (const m of text.matchAll(TOKEN)) {
			const writers = new Set(who.slice(m.index, m.index + m[0].length));
			credited.push({ token: m[0], writer: [...writers].join('+') });
		}
	};
	walk(ydoc.getXmlFragment('default'));
	return credited;
}

export async function attribution(editor: Editor, relay: string, ydoc?: Y.Doc) {
	const log = (await (await fetch(`${relay}/log`)).json()) as Log;
	const credited = ydoc ? yAuthors(ydoc, log) : pmAuthors(editor, log);
	// A token typed by A should be credited to A, and so on.
	const wrong = credited.filter((c) => !c.writer.split('+').includes(c.token[0]));
	const inDoc = [
		...editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n').matchAll(TOKEN)
	].length;
	return {
		tokensInScript: inDoc,
		credited: credited.length,
		wrong: wrong.length,
		sampleWrong: wrong.slice(0, 5)
	};
}
