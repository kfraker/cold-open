import { describe, expect, it } from 'vitest';
import {
	BLANK_TITLE,
	checkTitle,
	COPY_SUFFIX,
	copyTitle,
	LONG_TITLE,
	text,
	TITLE_MAX
} from './project-title.ts';

describe('checking a title', () => {
	it('accepts a title without spaces at the ends, and control characters as spaces', () => {
		expect(checkTitle('  Night\tShift \n')).toEqual({ ok: true, title: 'Night Shift' });
	});

	it(`refuses a blank title or one over ${TITLE_MAX} characters`, () => {
		for (const blank of ['', '   ', '\u0000\t'])
			expect(checkTitle(blank)).toEqual({ ok: false, error: BLANK_TITLE });
		expect(checkTitle('A'.repeat(TITLE_MAX))).toEqual({ ok: true, title: 'A'.repeat(TITLE_MAX) });
		expect(checkTitle('A'.repeat(TITLE_MAX + 1))).toEqual({ ok: false, error: LONG_TITLE });
	});

	it("reads a form field's text, or nothing for a file", () => {
		expect(text('Pilot')).toBe('Pilot');
		expect(text(null)).toBe('');
		expect(text(new File(['Pilot'], 'pilot.txt'))).toBe('');
	});
});

describe("a copy's title (story 1.7)", () => {
	it('is the title with "(copy)" after it', () => {
		expect(copyTitle('Night Shift')).toBe('Night Shift (copy)');
		expect(copyTitle('Night Shift (copy)')).toBe('Night Shift (copy) (copy)');
	});

	it('is shortened first when the title is too long for it, so it can still be renamed as it is', () => {
		const longest = 'A'.repeat(TITLE_MAX);
		const copied = copyTitle(longest);
		expect(copied).toHaveLength(TITLE_MAX);
		expect(copied).toBe('A'.repeat(TITLE_MAX - COPY_SUFFIX.length) + COPY_SUFFIX);
		expect(checkTitle(copied)).toEqual({ ok: true, title: copied });
		// Exactly long enough: nothing is cut.
		const fits = 'B'.repeat(TITLE_MAX - COPY_SUFFIX.length);
		expect(copyTitle(fits)).toBe(fits + COPY_SUFFIX);
	});

	it('doesn\'t leave a space before "(copy)" where it was shortened', () => {
		const room = TITLE_MAX - COPY_SUFFIX.length;
		const title = 'A'.repeat(room - 1) + ' Z' + 'A'.repeat(10);
		expect(copyTitle(title)).toBe('A'.repeat(room - 1) + COPY_SUFFIX);
	});

	it('never cuts an emoji in half', () => {
		const room = TITLE_MAX - COPY_SUFFIX.length;
		// The emoji takes two places, and would be split by cutting at `room`.
		const title = 'A'.repeat(room - 1) + '🎬' + 'A'.repeat(10);
		const copied = copyTitle(title);
		expect(copied).toBe('A'.repeat(room - 1) + COPY_SUFFIX);
		expect(copied.isWellFormed()).toBe(true);
		// An emoji that fits whole is kept.
		const fits = 'A'.repeat(room - 2) + '🎬' + 'A'.repeat(10);
		expect(copyTitle(fits)).toBe('A'.repeat(room - 2) + '🎬' + COPY_SUFFIX);
	});

	it('never cuts a character made of several parts, such as a family emoji or an accent', () => {
		const room = TITLE_MAX - COPY_SUFFIX.length;
		// Man, joiner, woman, joiner, girl: eight places, cut after the man by `room` (review, PR #52).
		const family = '👨‍👩‍👧';
		expect(copyTitle('A'.repeat(room - 3) + family + 'A'.repeat(10))).toBe(
			'A'.repeat(room - 3) + COPY_SUFFIX
		);
		// An e with its accent as a separate mark, cut between the two.
		expect(copyTitle('A'.repeat(room - 1) + 'é' + 'A'.repeat(10))).toBe(
			'A'.repeat(room - 1) + COPY_SUFFIX
		);
	});
});
