import { describe, expect, it } from 'vitest';
import { BLANK_TITLE, LONG_TITLE, readNewProject, TITLE_MAX, UNKNOWN_TYPE } from './new-project.ts';

function form(fields: Record<string, string>): FormData {
	const data = new FormData();
	for (const [name, value] of Object.entries(fields)) data.set(name, value);
	return data;
}

describe('reading the New project form', () => {
	it('accepts a title and a script type available so far, without spaces at the ends', () => {
		expect(readNewProject(form({ title: '  Night Shift \n', scriptType: 'feature' }))).toEqual({
			ok: true,
			title: 'Night Shift',
			scriptType: 'feature'
		});
	});

	it('refuses a blank title, keeping what was typed', () => {
		for (const title of ['', '   ', '\t\n'])
			expect(readNewProject(form({ title, scriptType: 'feature' }))).toEqual({
				ok: false,
				title,
				scriptType: 'feature',
				errors: { title: BLANK_TITLE }
			});
	});

	it('refuses a missing title, or a file sent in its place', () => {
		const withFile = form({ scriptType: 'feature' });
		withFile.set('title', new Blob(['Night Shift']));
		for (const data of [form({ scriptType: 'feature' }), withFile])
			expect(readNewProject(data)).toEqual({
				ok: false,
				title: '',
				scriptType: 'feature',
				errors: { title: BLANK_TITLE }
			});
	});

	it(`accepts a title of up to ${TITLE_MAX} characters, and refuses a longer one`, () => {
		const longest = 'A'.repeat(TITLE_MAX);
		expect(readNewProject(form({ title: ` ${longest} `, scriptType: 'feature' }))).toMatchObject({
			ok: true,
			title: longest
		});
		expect(readNewProject(form({ title: `${longest}A`, scriptType: 'feature' }))).toEqual({
			ok: false,
			title: `${longest}A`,
			scriptType: 'feature',
			errors: { title: LONG_TITLE }
		});
	});

	it("refuses a script type that isn't available, or none", () => {
		for (const [data, scriptType] of [
			[form({ title: 'Pilot', scriptType: 'sitcom' }), 'sitcom'],
			[form({ title: 'Pilot' }), '']
		] as const)
			expect(readNewProject(data)).toEqual({
				ok: false,
				title: 'Pilot',
				scriptType,
				errors: { scriptType: UNKNOWN_TYPE }
			});
	});

	it('says everything that is wrong at once', () => {
		expect(readNewProject(form({ title: ' ', scriptType: 'sitcom' }))).toEqual({
			ok: false,
			title: ' ',
			scriptType: 'sitcom',
			errors: { title: BLANK_TITLE, scriptType: UNKNOWN_TYPE }
		});
	});

	// Found in review (PR #50): the database can't store a NUL character, so a title with one was a
	// server error instead of a message. A title is one line, so control characters become spaces.
	it('turns control characters into spaces, so a title is always one storable line', () => {
		expect(
			readNewProject(form({ title: 'Night\tShift\u0000', scriptType: 'feature' }))
		).toMatchObject({ ok: true, title: 'Night Shift' });
		expect(readNewProject(form({ title: '\u0000\u001f\u007f', scriptType: 'feature' }))).toEqual({
			ok: false,
			title: '\u0000\u001f\u007f',
			scriptType: 'feature',
			errors: { title: BLANK_TITLE }
		});
	});
});
