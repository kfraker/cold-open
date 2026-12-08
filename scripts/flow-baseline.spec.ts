import { check, resolveConfig } from 'prettier';
import { describe, expect, it } from 'vitest';
import { BASELINE, baselineText } from './flow-baseline.ts';

describe('baselineText', () => {
	// A short list fits on one line and a long one doesn't; Prettier formats them differently.
	const lists = {
		short: ['F36/desktop', 'F36/phone'],
		long: Array.from({ length: 40 }, (_, i) => `F${i + 1}/desktop`)
	};

	for (const [size, covered] of Object.entries(lists)) {
		it(`is already formatted, for a ${size} list`, async () => {
			const options = { ...(await resolveConfig(BASELINE)), filepath: BASELINE };
			expect(await check(await baselineText(covered), options)).toBe(true);
		});
	}

	it('keeps every pair', async () => {
		expect(JSON.parse(await baselineText(lists.long))).toEqual({ covered: lists.long });
	});

	it('keeps the object on its own lines', async () => {
		expect(await baselineText(lists.short)).toBe(
			'{\n  "covered": ["F36/desktop", "F36/phone"]\n}\n'
		);
	});
});
