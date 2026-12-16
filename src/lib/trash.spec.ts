import { describe, expect, it } from 'vitest';
import { cantRestoreText, daysLeft, daysLeftText, TRASH_DAYS } from './trash.ts';

const DAY = 24 * 60 * 60 * 1000;
const deletedAt = new Date('2026-12-01T12:00:00Z');
const after = (ms: number) => new Date(deletedAt.getTime() + ms);

describe('days left to restore (story 1.8)', () => {
	it('is 30 just after deleting', () => {
		expect(TRASH_DAYS).toBe(30);
		expect(daysLeft(deletedAt, deletedAt)).toBe(30);
		expect(daysLeft(deletedAt, after(1))).toBe(30);
	});

	it('counts down a day at a time, the last day counting as 1', () => {
		expect(daysLeft(deletedAt, after(DAY))).toBe(29);
		expect(daysLeft(deletedAt, after(DAY + 1))).toBe(29);
		expect(daysLeft(deletedAt, after(29 * DAY))).toBe(1);
		expect(daysLeft(deletedAt, after(30 * DAY - 1))).toBe(1);
	});

	it('is 0 once the 30 days are up', () => {
		expect(daysLeft(deletedAt, after(30 * DAY))).toBe(0);
		expect(daysLeft(deletedAt, after(45 * DAY))).toBe(0);
	});

	it('reads "27 days left", or "1 day left"', () => {
		expect(daysLeftText(27)).toBe('27 days left');
		expect(daysLeftText(1)).toBe('1 day left');
	});
	it("says why a project couldn't be restored (review, PR #53)", () => {
		expect(cantRestoreText('Pilot')).toBe(
			"Couldn't restore Pilot. It may be back already, or its 30 days have run out."
		);
	});
});
