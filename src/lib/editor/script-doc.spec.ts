import { Transform } from '@tiptap/pm/transform';
import { describe, expect, it } from 'vitest';
import { scriptType } from '../script-types.ts';
import {
	applySteps,
	checkScript,
	emptyDoc,
	MAX_SCRIPT_SIZE,
	ScriptError,
	scriptFromJSON,
	scriptSchema
} from './script-doc.ts';

// A saved script and its changes (story 2.6, threat T15): what the server accepts.

const feature = scriptType('feature')!;
const schema = scriptSchema(feature);
const line = (type: string, text = '', extension: string | null = null) =>
	schema.node('element', { type, extension }, text ? schema.text(text) : undefined);
const script = (...lines: ReturnType<typeof line>[]) => schema.node('doc', null, lines);

describe('a saved script', () => {
	it('builds each type’s schema once', () => {
		expect(scriptSchema(feature)).toBe(schema);
	});

	it('starts empty, on the type’s starting element', () => {
		expect(emptyDoc(feature).toJSON()).toEqual({
			type: 'doc',
			content: [{ type: 'element', attrs: { type: 'sceneHeading', extension: null } }]
		});
	});

	it('accepts a script that fits its type', () => {
		const doc = script(
			line('sceneHeading', 'INT. BAR'),
			schema.node('pageBreak'),
			line('character', 'ANN', 'V.O.')
		);
		expect(() => checkScript(feature, doc)).not.toThrow();
		expect(scriptFromJSON(feature, doc.toJSON()).eq(doc)).toBe(true);
	});

	it('refuses an element the type doesn’t have', () => {
		expect(() => checkScript(feature, script(line('song', 'LA LA')))).toThrow(
			"Line 1 isn't an element of this script type."
		);
	});

	it('refuses an extension where it can’t be, or one that isn’t listed', () => {
		expect(() => checkScript(feature, script(line('action', 'x', 'V.O.')))).toThrow(
			"Line 1 has an extension it can't have."
		);
		expect(() =>
			checkScript(feature, script(line('sceneHeading'), line('character', 'ANN', 'LOUD')))
		).toThrow("Line 2 has an extension it can't have.");
		expect(() => checkScript(feature, script(line('character', 'ANN', 7 as never)))).toThrow(
			ScriptError
		);
	});

	it('refuses content the schema doesn’t allow', () => {
		const json = { type: 'doc', content: [] };
		expect(() => scriptFromJSON(feature, json)).toThrow(/doesn't fit its type/);
	});

	it('refuses something that isn’t a script', () => {
		expect(() => scriptFromJSON(feature, { type: 'video' })).toThrow(/That isn't a script/);
	});

	it('refuses a script that’s too long', () => {
		const long = script(line('action', 'x'.repeat(MAX_SCRIPT_SIZE)));
		expect(() => checkScript(feature, long)).toThrow('The script is too long.');
	});
});

describe('changes to a script', () => {
	const start = script(line('sceneHeading', 'INT. BAR'));

	it('applies steps and gives their maps', () => {
		const tr = new Transform(start)
			.insert(9, schema.text(' - DAY'))
			.setNodeAttribute(0, 'type', 'action');
		const result = applySteps(
			feature,
			start,
			tr.steps.map((step) => step.toJSON())
		);
		expect(result.doc.eq(tr.doc)).toBe(true);
		expect(result.maps).toHaveLength(2);
	});

	it('refuses a step that isn’t one', () => {
		expect(() => applySteps(feature, start, [{ stepType: 'teleport' }])).toThrow(
			/That isn't a change/
		);
	});

	it('refuses a step outside the script', () => {
		const far = new Transform(script(line('action', 'x'.repeat(50)))).delete(30, 40);
		expect(() => applySteps(feature, start, [far.steps[0]!.toJSON()])).toThrow(
			/A change doesn't apply/
		);
	});

	it('refuses a step that doesn’t apply', () => {
		// Joining a scene heading to nothing: there's no line after it.
		const tr = new Transform(script(line('sceneHeading', 'A'), line('action', 'B'))).join(3);
		expect(() => applySteps(feature, start, [tr.steps[0]!.toJSON()])).toThrow(
			/A change doesn't apply/
		);
	});

	it('refuses steps that leave a script that doesn’t fit its type', () => {
		const tr = new Transform(start).setNodeAttribute(0, 'type', 'song');
		expect(() => applySteps(feature, start, [tr.steps[0]!.toJSON()])).toThrow(
			"Line 1 isn't an element of this script type."
		);
	});
});
