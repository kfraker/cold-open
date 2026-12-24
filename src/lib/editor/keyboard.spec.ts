import { describe, expect, it, vi } from 'vitest';
import { keyboardInset, watchKeyboard, type Watched } from './keyboard.ts';

// How much of the page the on-screen keyboard covers (story 2.9), from the page's height and the
// visual viewport, as Safari on an iPhone reports them with the keyboard open.

const viewport = (height: number, offsetTop = 0, scale = 1) => ({ height, offsetTop, scale });

describe('keyboardInset', () => {
	it('is what the keyboard covers below the visual viewport', () => {
		expect(keyboardInset(844, viewport(508))).toBe(336);
	});

	it('counts the visual viewport moved down the page, as Safari does to show the cursor', () => {
		expect(keyboardInset(844, viewport(508, 100))).toBe(236);
	});

	it('is nothing where the keyboard shrinks the page itself, as on Firefox for Android', () => {
		expect(keyboardInset(508, viewport(508))).toBe(0);
	});

	it('is nothing while zoomed in, when the viewport is smaller because of the zoom', () => {
		expect(keyboardInset(844, viewport(422, 0, 2))).toBe(0);
	});

	it('is nothing without a visual viewport to tell', () => {
		expect(keyboardInset(844, null)).toBe(0);
	});

	it('rounds to whole pixels, and takes less than one as rounding, never below nothing', () => {
		expect(keyboardInset(844, viewport(507.6))).toBe(336);
		expect(keyboardInset(844, viewport(843.5))).toBe(0);
		expect(keyboardInset(844, viewport(844, 0.4))).toBe(0);
		expect(keyboardInset(844, viewport(900))).toBe(0);
	});
});

/** A window whose page and visual viewport change as a test says. */
function fakeWindow(withViewport = true) {
	const seen = Object.assign(new EventTarget(), viewport(844));
	const page = { clientHeight: 844 };
	const window = Object.assign(new EventTarget(), {
		document: { documentElement: page },
		visualViewport: withViewport ? seen : null
	}) as Watched & EventTarget;
	return { window, seen, page };
}

describe('watchKeyboard', () => {
	it('tells at once, then as the visual viewport resizes or moves, only when it changes', () => {
		const { window, seen, page } = fakeWindow();
		const onchange = vi.fn();
		const stop = watchKeyboard(window, onchange);
		expect(onchange.mock.calls).toEqual([[0]]);

		seen.height = 508;
		seen.dispatchEvent(new Event('resize'));
		seen.offsetTop = 100;
		seen.dispatchEvent(new Event('scroll'));
		// Nothing changed.
		seen.dispatchEvent(new Event('scroll'));
		expect(onchange.mock.calls).toEqual([[0], [336], [236]]);

		// The window resizing, such as turning the phone, is checked too.
		page.clientHeight = 390;
		seen.height = 290;
		seen.offsetTop = 0;
		window.dispatchEvent(new Event('resize'));
		expect(onchange.mock.calls.at(-1)).toEqual([100]);

		stop();
		seen.height = 844;
		seen.dispatchEvent(new Event('resize'));
		seen.dispatchEvent(new Event('scroll'));
		window.dispatchEvent(new Event('resize'));
		expect(onchange).toHaveBeenCalledTimes(4);
	});

	it('without a visual viewport, says nothing is covered and listens to the window alone', () => {
		const { window } = fakeWindow(false);
		const onchange = vi.fn();
		const stop = watchKeyboard(window, onchange);
		window.dispatchEvent(new Event('resize'));
		stop();
		expect(onchange.mock.calls).toEqual([[0]]);
	});
});
