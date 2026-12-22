import { describe, expect, it } from 'vitest';
import type { ScriptType } from '../script-type-schema.ts';
import { scriptType } from '../script-types.ts';
import { MOST, suggestRule, suggestionsFor, type Line } from './suggest.ts';

// What auto-complete suggests (story 2.5), from the feature screenplay's lists and the script.

const feature = scriptType('feature')!;
const character = (text: string): Line => ({ type: 'character', text });
const heading = (text: string): Line => ({ type: 'sceneHeading', text });
const action = (text: string): Line => ({ type: 'action', text });

/** The suggestions for `typed` on a new last line of element `type`, after `script`. */
function suggest(
	script: Line[],
	typed: Line,
	options: { extension?: string | null; picked?: boolean; type?: ScriptType } = {}
) {
	const lines = [...script, typed];
	return suggestionsFor(
		options.type ?? feature,
		lines,
		lines.length - 1,
		options.extension ?? null,
		options.picked
	);
}
const labels = (result: ReturnType<typeof suggest>) =>
	result?.options.map((option) => option.label);

/** The feature screenplay with its character extensions replaced. */
function withExtensions(extensions: string[]): ScriptType {
	const type = structuredClone(feature);
	const element = type.elements.find((element) => element.id === 'character')!;
	if (element.kind === 'text') element.suggest = { kind: 'characters', extensions };
	return type;
}

describe('the rules', () => {
	it('come from the script type, for character names and scene headings only', () => {
		expect(suggestRule(feature, 'character')?.kind).toBe('characters');
		expect(suggestRule(feature, 'sceneHeading')?.kind).toBe('sceneHeadings');
		expect(suggestRule(feature, 'dialogue')).toBeUndefined();
		expect(suggestRule(feature, 'pageBreak')).toBeUndefined();
		expect(suggestRule(feature, 'unknown')).toBeUndefined();
		expect(suggest([character('MAREN')], action('M'))).toBeNull();
	});
});

describe('character names', () => {
	const script = [
		heading('INT. LIGHTHOUSE - NIGHT'),
		character('Marcus'),
		action('Maren looks up.'),
		character('MAREN'),
		character('maren (V.O.)'),
		character('MARGOT'),
		character('  ')
	];

	it('suggests the names already used that start with what is typed, most used first', () => {
		const result = suggest(script, character('ma'));
		expect(result).toEqual({
			kind: 'names',
			from: 0,
			options: [
				{ label: 'MAREN', text: 'MAREN' },
				{ label: 'MARCUS', text: 'MARCUS' },
				{ label: 'MARGOT', text: 'MARGOT' }
			],
			preselect: true
		});
	});

	it('opens only once something is typed, and ignores the line being typed', () => {
		expect(suggest(script, character(''))).toBeNull();
		expect(suggest(script, character('   '))).toBeNull();
		expect(suggest([character('MA')], character('MA'))).toBeNull();
		expect(suggest([], character('MA'))).toBeNull();
	});

	it('replaces from the first letter, after any spaces before it', () => {
		const result = suggest(script, character('  marg'));
		expect(result).toMatchObject({ from: 2, options: [{ label: 'MARGOT' }] });
	});

	it('closes when only what is typed matches, and selects nothing when it is one of several', () => {
		expect(suggest(script, character('MARGOT'))).toBeNull();
		const result = suggest([...script, character('MAR')], character('Mar'));
		expect(labels(result)).toEqual(['MAREN', 'MAR', 'MARCUS', 'MARGOT']);
		expect(result?.preselect).toBe(false);
	});

	it(`shows ${MOST} at most`, () => {
		const many = 'ABCDEFGHIJ'.split('').map((letter) => character(`A${letter}`));
		expect(suggest(many, character('A'))?.options).toHaveLength(MOST);
	});

	it('suggests names with spaces in them, even after a space', () => {
		const result = suggest([character('OLD MAN')], character('old '));
		expect(labels(result)).toEqual(['OLD MAN']);
	});
});

describe('extensions', () => {
	const extensions = ['(V.O.)', '(O.S.)', "(CONT'D)"];

	it("are offered after a name and a space, with none selected, to replace from the name's end", () => {
		const result = suggest([], character('MAREN  '));
		expect(labels(result)).toEqual(extensions);
		expect(result).toMatchObject({ kind: 'extensions', from: 5, preselect: false });
		expect(result?.options[0]).toEqual({ label: '(V.O.)', text: '', extension: 'V.O.' });
	});

	it('are offered as soon as a name is chosen from the list', () => {
		const result = suggest([character('MAREN')], character('MAREN'), { picked: true });
		expect(labels(result)).toEqual(extensions);
		expect(result).toMatchObject({ from: 5, preselect: false });
	});

	it('narrow to what is typed after the space, with or without the bracket', () => {
		expect(suggest([], character('MAREN (v'))).toMatchObject({
			from: 5,
			options: [{ label: '(V.O.)' }],
			preselect: true
		});
		expect(suggest([], character('MAREN O'))).toMatchObject({
			options: [{ label: '(O.S.)' }],
			preselect: false
		});
		expect(labels(suggest([], character('MAREN (')))).toEqual(extensions);
		expect(suggest([], character('MAREN (X'))).toBeNull();
	});

	// Found in review: a new name ending in one letter, such as MR. C, lost it to (CONT'D) on Enter.
	it("aren't ready to choose without the bracket, so Enter keeps a name's last letter", () => {
		expect(suggest([], character('MR. C'))).toMatchObject({
			options: [{ label: "(CONT'D)" }],
			preselect: false
		});
		expect(suggest([], character('MR. (C'))?.preselect).toBe(true);
	});

	it('close once one is typed in full', () => {
		expect(suggest([], character('MAREN (V.O.)'))).toBeNull();
		expect(suggest([], character('MAREN V.O.'))).toBeNull();
	});

	it('select nothing when what is typed is one of several', () => {
		const type = withExtensions(['V.O.', 'V.O.X']);
		const result = suggest([], character('MAREN (V.O.'), { type });
		expect(labels(result)).toEqual(['(V.O.)', '(V.O.X)']);
		expect(result?.preselect).toBe(false);
	});

	it('are not offered when the line has one already, or the type has none', () => {
		expect(suggest([], character('MAREN '), { extension: 'V.O.' })).toBeNull();
		expect(suggest([], character('MAREN'), { extension: 'V.O.', picked: true })).toBeNull();
		const none = withExtensions([]);
		expect(suggest([], character('MAREN '), { type: none })).toBeNull();
		expect(suggest([], character('MAREN'), { picked: true, type: none })).toBeNull();
	});

	it('still lets names be suggested on a line that has one', () => {
		const result = suggest([character('MAREN')], character('MA'), { extension: 'V.O.' });
		expect(labels(result)).toEqual(['MAREN']);
	});

	it('are not offered without a name before the space', () => {
		expect(suggest([], character('MAREN'))).toBeNull();
	});
});

describe('scene headings', () => {
	it('suggest INT., EXT. and INT./EXT. from the first letter, each followed by a space', () => {
		const result = suggest([], heading('i'));
		expect(result).toEqual({
			kind: 'starts',
			from: 0,
			options: [
				{ label: 'INT.', text: 'INT. ' },
				{ label: 'INT./EXT.', text: 'INT./EXT. ' }
			],
			preselect: true
		});
		expect(labels(suggest([], heading('E')))).toEqual(['EXT.']);
	});

	it('select nothing when a start is typed in full but another starts the same way', () => {
		const result = suggest([], heading('INT.'));
		expect(labels(result)).toEqual(['INT.', 'INT./EXT.']);
		expect(result?.preselect).toBe(false);
		expect(suggest([], heading('EXT.'))).toBeNull();
	});

	it('suggest nothing before anything is typed, after a space, or for other text', () => {
		expect(suggest([], heading(''))).toBeNull();
		expect(suggest([], heading(' I'))).toBeNull();
		expect(suggest([], heading('MONTAGE'))).toBeNull();
		expect(suggest([], heading('INT.KITCHEN'))).toBeNull();
	});

	const script = [
		heading('INT. KITCHEN - DAY'),
		heading('ext. kitchen garden - dusk'),
		heading('INT./EXT.  KITCHEN -  DUSK'),
		heading('INT. KILN - NIGHT'),
		heading('EXT. KEEP'),
		heading('INT. KEEP - DAYBREAK'),
		heading('MONTAGE'),
		action('INT. KNOT GARDEN - DAY')
	];

	it('suggest the locations already used, most used first, then A to Z, followed by " - "', () => {
		const result = suggest(script, heading('INT. k'));
		expect(result).toMatchObject({ kind: 'locations', from: 5, preselect: true });
		expect(labels(result)).toEqual(['KEEP', 'KITCHEN', 'KILN', 'KITCHEN GARDEN']);
		expect(result?.options[1]).toEqual({ label: 'KITCHEN', text: 'KITCHEN - ' });
	});

	it('find the location after the longest start, and any extra spaces', () => {
		expect(suggest(script, heading('int./ext.   kitchen g'))).toMatchObject({
			from: 12,
			options: [{ label: 'KITCHEN GARDEN' }]
		});
		expect(suggest(script, heading('INT. '))).toBeNull();
	});

	it('suggest times of day after " - ": the most used first, then in the type\'s order', () => {
		const result = suggest(script, heading('INT. KITCHEN - d'));
		expect(result).toMatchObject({ kind: 'times', from: 15, preselect: true });
		expect(labels(result)).toEqual(['DUSK', 'DAY', 'DAYBREAK', 'DAWN']);
		expect(result?.options[0]).toEqual({ label: 'DUSK', text: 'DUSK' });
		expect(labels(suggest([], heading('INT. KITCHEN - MO')))).toEqual(['MORNING', 'MOMENTS LATER']);
	});

	// Found in review: a sub-location after " - " was only ever offered times.
	it('suggest a known sub-location after " - " when no time of day matches', () => {
		const rooms = [heading('INT. HOUSE - KITCHEN - DAY'), heading('INT. HOUSE - DEN - NIGHT')];
		const result = suggest(rooms, heading('INT. HOUSE - K'));
		expect(result).toMatchObject({ kind: 'locations', from: 5, preselect: true });
		expect(result?.options).toEqual([{ label: 'HOUSE - KITCHEN', text: 'HOUSE - KITCHEN - ' }]);
		expect(labels(suggest(rooms, heading('INT. HOUSE - D')))).toEqual(['DAY', 'DAWN', 'DUSK']);
		expect(suggest(rooms, heading('INT. HOUSE - X'))).toBeNull();
	});

	it('find the time after any extra spaces, and wait for a letter', () => {
		expect(suggest([], heading('INT. KITCHEN -   n'))).toMatchObject({
			from: 17,
			options: [{ label: 'NIGHT' }]
		});
		expect(suggest([], heading('INT. KITCHEN - '))).toBeNull();
		expect(suggest([], heading('INT. KITCHEN - NIGHT'))).toBeNull();
	});
});
