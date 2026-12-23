// A script as saved (story 2.6): its ProseMirror document, checked against its script type, and
// the changes (steps) that move it on. The server applies every change it's sent here before
// keeping it, so a change that doesn't fit the script, from a faulty or hostile editor, is refused
// and never reaches the other writer or the saved copy (threat T15).
import { getSchema } from '@tiptap/core';
import type { Node as PmNode, Schema } from '@tiptap/pm/model';
import { Step, type StepMap } from '@tiptap/pm/transform';
import type { ScriptType } from '../script-type-schema.ts';
import { emptyScript, scriptExtensions, textElementIds } from './script-schema.ts';
import { suggestRule } from './suggest.ts';

/**
 * The largest script that's saved, in ProseMirror's positions (about a character each). A
 * 150-page script is about 250,000; this is room for a script several times longer, and keeps a
 * runaway paste from filling the free database.
 */
export const MAX_SCRIPT_SIZE = 2_000_000;

/** The most steps one save may send. The editor sends more in several saves. */
export const MAX_STEPS = 1000;

const schemas = new Map<string, Schema>();

/** The document schema for a script type, built once. */
export function scriptSchema(type: ScriptType): Schema {
	let schema = schemas.get(type.id);
	if (!schema) {
		schema = getSchema(scriptExtensions(type));
		schemas.set(type.id, schema);
	}
	return schema;
}

/** A script type's empty script, as a document. */
export const emptyDoc = (type: ScriptType): PmNode =>
	scriptSchema(type).nodeFromJSON(emptyScript(type));

/** Why a script or a change was refused. */
export class ScriptError extends Error {}

/**
 * Checks a script fits its type: the schema's own rules (which elements can hold what), and every
 * element is one of the type's with an extension only where it can have one. Throws a ScriptError
 * if not.
 */
export function checkScript(type: ScriptType, doc: PmNode): void {
	if (doc.nodeSize > MAX_SCRIPT_SIZE) throw new ScriptError('The script is too long.');
	try {
		doc.check();
	} catch (e) {
		throw new ScriptError(`The script doesn't fit its type: ${(e as Error).message}`);
	}
	const elements = textElementIds(type);
	doc.forEach((node, _offset, index) => {
		if (node.type.name !== 'element') return;
		const { type: id, extension } = node.attrs as { type: unknown; extension: unknown };
		if (typeof id !== 'string' || !elements.includes(id))
			throw new ScriptError(`Line ${index + 1} isn't an element of this script type.`);
		if (extension === null) return;
		const rule = suggestRule(type, id);
		const allowed = rule?.kind === 'characters' ? rule.extensions : [];
		if (typeof extension !== 'string' || !allowed.includes(extension))
			throw new ScriptError(`Line ${index + 1} has an extension it can't have.`);
	});
}

/**
 * A script read back from its JSON, checked against its type unless `check` is false, as for one
 * already kept: one that fitted the type when saved still opens if the type changes later (code
 * review, story 2.6). Throws a ScriptError if it isn't one.
 */
export function scriptFromJSON(type: ScriptType, json: unknown, check = true): PmNode {
	let doc: PmNode;
	try {
		doc = scriptSchema(type).nodeFromJSON(json);
	} catch (e) {
		throw new ScriptError(`That isn't a script: ${(e as Error).message}`);
	}
	if (check) checkScript(type, doc);
	return doc;
}

/**
 * Applies steps, as sent in their JSON, to a script. Returns the new script, the steps as read
 * (only what ProseMirror reads of each, which is what's kept and passed on), and each step's map
 * (for who wrote what). Throws a ScriptError if a step doesn't apply or, unless `check` is false
 * (as for changes already kept), if the result doesn't fit the type.
 */
export function applySteps(
	type: ScriptType,
	doc: PmNode,
	steps: readonly unknown[],
	check = true
): { doc: PmNode; steps: Step[]; maps: StepMap[] } {
	const schema = scriptSchema(type);
	const read: Step[] = [];
	const maps: StepMap[] = [];
	for (const json of steps) {
		let step: Step;
		try {
			step = Step.fromJSON(schema, json);
		} catch (e) {
			throw new ScriptError(`That isn't a change: ${(e as Error).message}`);
		}
		// A step outside the script throws, rather than failing.
		let result: ReturnType<Step['apply']>;
		try {
			result = step.apply(doc);
		} catch (e) {
			throw new ScriptError(`A change doesn't apply: ${(e as Error).message}`);
		}
		if (!result.doc) throw new ScriptError(`A change doesn't apply: ${result.failed}`);
		doc = result.doc;
		read.push(step);
		maps.push(step.getMap());
	}
	if (check) checkScript(type, doc);
	return { doc, steps: read, maps };
}
