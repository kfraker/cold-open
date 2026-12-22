import { describe, expect, it } from 'vitest';
import feature from './script-types/feature.json';
import {
	charactersPerLine,
	checkScriptType,
	linesPerPage,
	type TextElement
} from './script-type-schema.ts';

// These tests break the definition on purpose, with values of the wrong kind, so its fields are
// loosely typed here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Editable = Record<string, any>;

/** A copy of the feature screenplay, changed by `edit`, then checked. */
function broken(edit: (definition: Editable) => void): string[] {
	const definition = structuredClone(feature) as Editable;
	edit(definition);
	const result = checkScriptType(definition);
	expect(result.ok).toBe(false);
	return result.ok ? [] : result.errors;
}
const element = (definition: Editable, id: string) =>
	definition.elements.find((element: { id: string }) => element.id === id);

describe('the script-type format', () => {
	it('accepts the feature screenplay', () => {
		const result = checkScriptType(feature);
		expect(result).toEqual({ ok: true, type: feature });
	});

	it('says when the definition is not an object at all', () => {
		expect(checkScriptType('feature')).toEqual({
			ok: false,
			errors: ['The definition: Invalid input: expected object, received string']
		});
	});

	it('names each missing or unknown field, with where it is', () => {
		const errors = broken((definition) => {
			delete definition.source.title;
			delete definition.source.url;
			delete element(definition, 'shot').kind;
			definition.colour = 'red';
		});
		expect(errors).toEqual([
			'source.title: This is missing.',
			'source.url: This is missing.',
			'elements[6] ("Shot").kind: This is missing: "text" or "pageBreak".',
			'The definition: Unrecognized key: "colour"'
		]);
	});

	it('refuses blank text and spaces at either end, rather than trimming them', () => {
		const errors = broken((definition) => {
			definition.name = 'Feature screenplay ';
			definition.summary = '';
			definition.source.title = ' ';
			definition.source.by = '';
			element(definition, 'action').note = '  ';
		});
		expect(errors).toEqual([
			'name: Take out the spaces at the start or end.',
			'summary: Give it a one-line summary.',
			'source.title: Give the title of the guide.',
			'source.by: Say who wrote or published the guide.',
			'elements[1] ("Action").note: Write the note, or leave it out.'
		]);
	});

	it('accepts margins that leave exactly 1 inch, which floating point makes 0.9999…', () => {
		const definition = structuredClone(feature) as Editable;
		definition.page.margins = { top: 4.5, bottom: 5.5, left: 4.4, right: 3.1 };
		definition.elements = [
			{ ...element(definition, 'action'), width: 1, keys: { enter: 'action' } }
		];
		definition.start = 'action';
		expect(checkScriptType(definition).ok).toBe(true);
		definition.elements[0].width = 1.1;
		expect(checkScriptType(definition)).toEqual({
			ok: false,
			errors: [
				'elements[0] ("Action").width: "Action" runs past the right margin: it ends 1.1 inches from the left margin, but the text is 1 inch wide.'
			]
		});
	});

	it('names the element by its name when one of its fields is wrong', () => {
		const errors = broken((definition) => {
			element(definition, 'dialogue').align = 'justify';
			element(definition, 'character').caps = 'lower';
		});
		expect(errors).toEqual([
			'elements[2] ("Character").caps: Invalid option: expected one of "upper"|"asWritten"',
			'elements[4] ("Dialogue").align: Invalid option: expected one of "left"|"center"|"right"'
		]);
	});

	it('refuses an element kind it does not know', () => {
		expect(broken((definition) => (element(definition, 'shot').kind = 'image'))).toEqual([
			'elements[6] ("Shot").kind: Each element\'s kind must be "text" or "pageBreak".'
		]);
	});

	it('refuses measurements off the character and line grid', () => {
		const errors = broken((definition) => {
			element(definition, 'dialogue').left = 1.05;
			element(definition, 'parenthetical').width = -2.5;
			definition.page.margins.top = 1.1;
		});
		expect(errors).toEqual([
			'page.margins.top: The top margin must be a whole number of lines: a multiple of 1/6 inch.',
			'elements[3] ("Parenthetical").width: The width must be more than 0.',
			'elements[4] ("Dialogue").left: The left indent must be a whole number of characters: a multiple of 0.1 inch.'
		]);
	});

	it('refuses an element that runs past the right margin', () => {
		expect(broken((definition) => (element(definition, 'dialogue').width = 5.5))).toEqual([
			'elements[4] ("Dialogue").width: "Dialogue" runs past the right margin: it ends 6.5 inches from the left margin, but the text is 6 inches wide.'
		]);
		expect(broken((definition) => (element(definition, 'character').left = 6))).toEqual([
			'elements[2] ("Character").left: "Character" starts at or past the right margin: it\'s indented 6 inches, but the text is 6 inches wide.'
		]);
	});

	it('shows where a problem is even when an element has no name, or is not an object', () => {
		expect(
			broken((definition) => {
				element(definition, 'dialogue').name = '';
				definition.elements.push(null);
			})
		).toEqual([
			'elements[4].name: Give it a name.',
			'elements[10]: Each element\'s kind must be "text" or "pageBreak".'
		]);
	});

	it('checks the page as a whole only once every field has the right kind of value', () => {
		const narrow = (definition: Editable) => {
			definition.page.margins.left = 3.5;
			definition.page.margins.right = 4;
		};
		expect(broken(narrow)).toContain(
			'elements[0] ("Scene heading").width: "Scene heading" runs past the right margin: it ends 6 inches from the left margin, but the text is 1 inch wide.'
		);
		expect(
			broken((definition) => {
				narrow(definition);
				definition.name = 7;
			})
		).toEqual(['name: Invalid input: expected string, received number']);
	});

	it('refuses margins that leave too little room for text', () => {
		expect(
			broken((definition) => {
				definition.page.margins.left = 4;
				definition.page.margins.right = 4;
				definition.page.margins.bottom = 9.5;
			})
		).toEqual([
			'page.margins: The left and right margins leave 0.5 inches for text; leave at least 1 inch.',
			'page.margins: The top and bottom margins leave 0.5 inches for text; leave at least 1 inch.'
		]);
	});

	it('refuses two elements with the same id', () => {
		expect(broken((definition) => (element(definition, 'shot').id = 'action'))).toEqual([
			'elements[6] ("Shot").id: Another element already has the id "action".',
			// Its rules now lead back to it, as that id.
			'elements[6] ("Shot").keys.emptyEnter: Enter on an empty line must change "Shot" to another element.'
		]);
	});

	it('needs Enter and Tab to lead to an element that holds text', () => {
		const errors = broken((definition) => {
			element(definition, 'dialogue').keys.enter = 'song';
			element(definition, 'action').keys.tab = 'pageBreak';
		});
		expect(errors).toEqual([
			'elements[1] ("Action").keys.tab: Tab on an empty line can\'t make "Page break": choose an element that holds text.',
			'elements[4] ("Dialogue").keys.enter: There\'s no element with the id "song" for Enter to make.'
		]);
		expect(
			broken((definition) => {
				element(definition, 'character').keys.shiftTab = 'Big Shot';
				delete element(definition, 'shot').keys.enter;
				element(definition, 'general').keys.space = 'action';
				delete element(definition, 'centered').keys;
			})
		).toEqual([
			'elements[2] ("Character").keys.shiftTab: Use letters and digits only, starting with a lower-case letter, such as "sceneHeading".',
			'elements[6] ("Shot").keys.enter: This is missing.',
			'elements[7] ("General").keys: Unrecognized key: "space"',
			'elements[8] ("Centred text").keys: This is missing.'
		]);
	});

	it('needs Enter and Tab on an empty line to change it to another element', () => {
		const errors = broken((definition) => {
			element(definition, 'action').keys.emptyEnter = 'action';
			element(definition, 'dialogue').keys.tab = 'dialogue';
			element(definition, 'dialogue').keys.shiftTab = 'dialogue';
			// Enter at the end of a line can make another of the same, as action does.
			element(definition, 'shot').keys.enter = 'shot';
		});
		expect(errors).toEqual([
			'elements[1] ("Action").keys.emptyEnter: Enter on an empty line must change "Action" to another element.',
			'elements[4] ("Dialogue").keys.tab: Tab on an empty line must change "Dialogue" to another element.',
			'elements[4] ("Dialogue").keys.shiftTab: Shift+Tab on an empty line must change "Dialogue" to another element.'
		]);
	});

	it("needs a page break's id to be pageBreak, which the editor uses for it", () => {
		expect(broken((definition) => (element(definition, 'pageBreak').id = 'forcedBreak'))).toEqual([
			'elements[9] ("Page break").id: A page break\'s id must be "pageBreak".'
		]);
	});

	it('needs a starting element that exists and holds text', () => {
		expect(broken((definition) => (definition.start = 'montage'))).toEqual([
			'start: There\'s no element with the id "montage" to start with.'
		]);
		expect(broken((definition) => (definition.start = 'Scene Heading'))).toEqual([
			'start: Use letters and digits only, starting with a lower-case letter, such as "sceneHeading".'
		]);
		expect(broken((definition) => (definition.start = 'pageBreak'))).toEqual([
			'start: A script can\'t start with "Page break": choose an element that holds text.'
		]);
	});

	it('checks ids, names, the guide and the element list', () => {
		const errors = broken((definition) => {
			definition.id = 'Feature Film';
			definition.name = '  ';
			definition.source.url = 'http://example.com';
			definition.elements = [];
		});
		expect(errors).toEqual([
			'id: Use lower-case letters, digits and hyphens, such as "feature".',
			'name: Give it a name.',
			'source.url: Use a full https:// address.',
			'elements: List at least one element.',
			'start: There\'s no element with the id "sceneHeading" to start with.'
		]);
		expect(broken((definition) => (element(definition, 'shot').id = 'big-shot'))).toEqual([
			'elements[6] ("Shot").id: Use letters and digits only, starting with a lower-case letter, such as "sceneHeading".'
		]);
	});

	// Story 2.5: what auto-complete suggests in an element.
	it('checks the suggestion lists, one problem at a time', () => {
		const errors = broken((definition) => {
			element(definition, 'character').suggest.extensions = ['V.O. ', '(O.S.)', 'CONT D', ''];
			const heading = element(definition, 'sceneHeading').suggest;
			heading.starts = ['INT. ', 'I E', '(X)'];
			heading.times = [' DAY', 'MOMENTS LATER', ''];
		});
		expect(errors).toEqual([
			'elements[0] ("Scene heading").suggest.starts[0]: Take out the spaces at the start or end.',
			'elements[0] ("Scene heading").suggest.starts[1]: Write the start without spaces.',
			'elements[0] ("Scene heading").suggest.times[0]: Take out the spaces at the start or end.',
			'elements[0] ("Scene heading").suggest.times[2]: Write the time of day.',
			'elements[2] ("Character").suggest.extensions[0]: Take out the spaces at the start or end.',
			'elements[2] ("Character").suggest.extensions[1]: Write the extension without brackets: they are added around it.',
			'elements[2] ("Character").suggest.extensions[2]: Write the extension without spaces.',
			'elements[2] ("Character").suggest.extensions[3]: Write the extension.'
		]);
	});

	// Found in review: a repeat crashed the editor's list, and lower case was never suggested.
	it('lists each suggestion once, in capitals', () => {
		const errors = broken((definition) => {
			element(definition, 'character').suggest.extensions = ['V.O.', 'v.o.', 'V.O.'];
			const heading = element(definition, 'sceneHeading').suggest;
			heading.starts = ['INT.', 'INT.'];
			heading.times = ['DAY', 'Night', 'DAY'];
		});
		expect(errors).toEqual([
			'elements[0] ("Scene heading").suggest.starts[1]: "INT." is listed already.',
			'elements[0] ("Scene heading").suggest.times[1]: Write the time of day in capitals.',
			'elements[0] ("Scene heading").suggest.times[2]: "DAY" is listed already.',
			'elements[2] ("Character").suggest.extensions[1]: Write the extension in capitals.',
			'elements[2] ("Character").suggest.extensions[2]: "V.O." is listed already.'
		]);
	});

	it('keeps the suggestion lists short', () => {
		const errors = broken((definition) => {
			element(definition, 'character').suggest.extensions = 'ABCDEFGHI'.split('');
			const heading = element(definition, 'sceneHeading').suggest;
			heading.starts = 'ABCDEFGHI'.split('');
			heading.times = 'ABCDEFGHIJKLMNOPQRSTU'.split('');
		});
		expect(errors).toEqual([
			'elements[0] ("Scene heading").suggest.starts: List 8 starts at most.',
			'elements[0] ("Scene heading").suggest.times: List 20 times at most.',
			'elements[2] ("Character").suggest.extensions: List 8 extensions at most.'
		]);
		expect(
			broken((definition) => (element(definition, 'sceneHeading').suggest.starts = []))
		).toEqual([
			'elements[0] ("Scene heading").suggest.starts: List at least one start, such as "INT.".'
		]);
	});

	it('needs a known kind of suggestion, and nothing else', () => {
		const errors = broken((definition) => {
			delete element(definition, 'character').suggest.kind;
			element(definition, 'action').suggest = { kind: 'places' };
			element(definition, 'shot').suggest = { kind: 'characters', extensions: [], extra: 1 };
		});
		expect(errors).toEqual([
			'elements[1] ("Action").suggest.kind: Each suggestion kind must be "characters" or "sceneHeadings".',
			'elements[2] ("Character").suggest.kind: This is missing: "characters" or "sceneHeadings".',
			'elements[6] ("Shot").suggest: Unrecognized key: "extra"'
		]);
	});
});

describe('the feature screenplay', () => {
	const type = checkScriptType(feature);
	if (!type.ok) throw new Error(type.errors.join('\n'));
	const text = (id: string) =>
		type.type.elements.find((element) => element.id === id) as TextElement;

	it("suggests INT., EXT. and INT./EXT., times of day, and (V.O.), (O.S.) and (CONT'D)", () => {
		expect(text('sceneHeading').suggest).toEqual({
			kind: 'sceneHeadings',
			starts: ['INT.', 'EXT.', 'INT./EXT.'],
			times: expect.arrayContaining(['DAY', 'NIGHT', 'CONTINUOUS'])
		});
		expect(text('character').suggest).toEqual({
			kind: 'characters',
			extensions: ['V.O.', 'O.S.', "CONT'D"]
		});
	});

	it('cites its formatting guide', () => {
		expect(type.type.source).toEqual({
			title: 'Basic Screenplay Format',
			by: 'Chris Huntley, Screenplay.com',
			url: 'https://screenplay.com/pages/basic-screenplay-format'
		});
	});

	it('has every element the story lists, and starts with a scene heading', () => {
		expect(type.type.elements.map((element) => element.name)).toEqual([
			'Scene heading',
			'Action',
			'Character',
			'Parenthetical',
			'Dialogue',
			'Transition',
			'Shot',
			'General',
			'Centred text',
			'Page break'
		]);
		expect(type.type.start).toBe('sceneHeading');
	});

	it('fits the standard page: 54 lines, 60 characters across, 35 for dialogue', () => {
		expect(linesPerPage(type.type)).toBe(54);
		expect(charactersPerLine(type.type, text('action'))).toBe(60);
		expect(charactersPerLine(type.type, text('dialogue'))).toBe(35);
		expect(charactersPerLine(type.type, text('parenthetical'))).toBe(25);
		expect(charactersPerLine(type.type, text('character'))).toBe(37);
	});
});
