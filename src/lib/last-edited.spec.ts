import { describe, expect, it, vi } from 'vitest';
import { fullDate, lastEdited } from './last-edited.ts';

// 3:00 PM on Saturday Dec 12, 2026 in New York (UTC-5).
const now = new Date('2026-12-12T20:00:00Z');
const NEW_YORK = 'America/New_York';
const at = (iso: string) => lastEdited(new Date(iso), now, NEW_YORK);

describe('last edited', () => {
	it('says "just now" for the last minute, and for a time slightly ahead of the clock', () => {
		expect(at('2026-12-12T20:00:00Z')).toBe('just now');
		expect(at('2026-12-12T19:59:01Z')).toBe('just now');
		expect(at('2026-12-12T20:00:30Z')).toBe('just now');
	});

	it('counts minutes for the last hour', () => {
		expect(at('2026-12-12T19:59:00Z')).toBe('1 minute ago');
		expect(at('2026-12-12T19:00:01Z')).toBe('59 minutes ago');
	});

	it('counts hours earlier today', () => {
		expect(at('2026-12-12T19:00:00Z')).toBe('1 hour ago');
		// Midnight in New York.
		expect(at('2026-12-12T05:00:00Z')).toBe('15 hours ago');
	});

	it('says "yesterday" for the day before, even when it was only a few hours ago', () => {
		expect(at('2026-12-12T04:59:00Z')).toBe('yesterday');
		expect(at('2026-12-11T05:00:00Z')).toBe('yesterday');
		// The same moment is already today in UTC.
		expect(lastEdited(new Date('2026-12-12T04:59:00Z'), now, 'UTC')).toBe('15 hours ago');
	});

	it('counts days within the week', () => {
		expect(at('2026-12-10T12:00:00Z')).toBe('2 days ago');
		expect(at('2026-12-06T12:00:00Z')).toBe('6 days ago');
	});

	it('gives the date after that, with the year only when it is not this one', () => {
		expect(at('2026-12-05T12:00:00Z')).toBe('Dec 5');
		expect(at('2026-01-01T12:00:00Z')).toBe('Jan 1');
		expect(at('2025-12-31T12:00:00Z')).toBe('Dec 31, 2025');
	});
});

describe('the full date', () => {
	it('gives the date and time in the time zone', () => {
		expect(fullDate(new Date('2026-12-03T21:15:00Z'), NEW_YORK)).toBe('Dec 3, 2026, 4:15 PM');
		expect(fullDate(new Date('2026-12-03T21:15:00Z'), 'UTC')).toBe('Dec 3, 2026, 9:15 PM');
	});
});

describe('the formatters', () => {
	it('are made once per time zone, not on every call', () => {
		// Found in review (PR #47): every card's date made new ones each minute.
		const when = new Date('2025-11-30T12:00:00Z');
		lastEdited(when, now, 'Asia/Tokyo');
		fullDate(when, 'Asia/Tokyo');
		const made = vi.spyOn(Intl, 'DateTimeFormat');
		for (let i = 0; i < 3; i++) {
			lastEdited(when, now, 'Asia/Tokyo');
			fullDate(when, 'Asia/Tokyo');
		}
		expect(made).not.toHaveBeenCalled();
		made.mockRestore();
	});
});
