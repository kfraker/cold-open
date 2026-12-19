import { describe, expect, it } from 'vitest';
import { scriptType } from '../script-types.ts';
import { elementName, elementStyles } from './element-styles.ts';

const feature = scriptType('feature')!;
const css = elementStyles(feature, '.script');
const rule = (id: string) => css.split('\n').find((line) => line.includes(`"${id}"`));

describe('elementStyles', () => {
	it('gives each element its indent, width, alignment, capitals and space before, from the type', () => {
		expect(rule('sceneHeading')).toBe(
			'.script [data-type="sceneHeading"] { margin: calc(var(--line) * 1) 0 0 calc(var(--in) * 0); max-width: calc(var(--in) * 6); text-align: left; text-transform: uppercase; }'
		);
		expect(rule('dialogue')).toContain('margin: calc(var(--line) * 0) 0 0 calc(var(--in) * 1);');
		expect(rule('dialogue')).toContain('max-width: calc(var(--in) * 3.5);');
		expect(rule('dialogue')).toContain('text-transform: none;');
		expect(rule('parenthetical')).toContain('calc(var(--in) * 1.5);');
		expect(rule('transition')).toContain('text-align: right;');
		expect(rule('centered')).toContain('text-align: center;');
	});

	it('lets an element with no width run to the right margin', () => {
		// 8.5in page, 1.5in and 1in margins, indented 2.3in: 3.7in left.
		expect(rule('character')).toContain('max-width: calc(var(--in) * 3.7);');
	});

	it('gives a page break a line of space, and the first element none', () => {
		expect(rule('pageBreak')).toBe('.script [data-type="pageBreak"] { margin: var(--line) 0 0; }');
		expect(css.split('\n').at(-1)).toBe('.script > :first-child { margin-top: 0; }');
	});
});

describe('elementName', () => {
	it('names an element as its type does, and shows an unknown id as it is', () => {
		expect(elementName(feature, 'sceneHeading')).toBe('Scene heading');
		expect(elementName(feature, 'pageBreak')).toBe('Page break');
		expect(elementName(feature, 'chorus')).toBe('chorus');
	});
});
