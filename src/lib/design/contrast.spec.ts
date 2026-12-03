import { describe, expect, it } from 'vitest';
import { contrast, luminance } from './contrast';

describe('contrast', () => {
	it('is 21 for black on white, in either order', () => {
		expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
		expect(contrast('#FFFFFF', '#000000')).toBeCloseTo(21);
	});

	it('is 1 for a colour on itself', () => {
		expect(contrast('#777777', '#777777')).toBe(1);
	});

	it('matches the published value for mid grey on white', () => {
		// #767676 is the lightest grey that passes AA (4.5:1) on white.
		expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
		expect(contrast('#777777', '#ffffff')).toBeLessThan(4.5);
	});

	it('uses the linear part of the curve for very dark channels', () => {
		expect(luminance('#010101')).toBeCloseTo(1 / 255 / 12.92, 8);
	});

	it('refuses anything but #rrggbb', () => {
		expect(() => luminance('#fff')).toThrow('Not a #rrggbb colour: "#fff"');
		expect(() => luminance('red')).toThrow();
	});
});
