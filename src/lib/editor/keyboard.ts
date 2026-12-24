// The on-screen keyboard (story 2.9): how much of the page it covers, so the phone toolbar can sit
// just above it, with the cursor in view above that.
//
// Browsers do one of two things when the keyboard opens. Some shrink the page (the layout
// viewport) to the space left above it, as Firefox on Android does: then the keyboard covers
// nothing of the page. Others draw the keyboard over the page, as Safari on an iPhone and Chrome on
// Android do: only the visual viewport, the part of the page still showing, gets smaller, and the
// keyboard covers what's left of the page below it. Measuring against the page's own height, not
// the window's, works for both, with no setting to tell the browser which (a viewport setting for
// it, `interactive-widget`, is Chrome's and Firefox's alone, and Safari warns about it).

/** The visual viewport, as far as this reads it. */
export type Seen = { height: number; offsetTop: number; scale: number };

/**
 * How many CSS pixels at the bottom of the page (`layoutHeight` tall) the keyboard covers. None
 * while zoomed in, when the visual viewport is smaller because of the zoom, not a keyboard, or
 * with no visual viewport to tell. Anything under 1 pixel is rounding.
 */
export function keyboardInset(layoutHeight: number, seen: Seen | null): number {
	if (!seen || seen.scale > 1.01) return 0;
	const covered = layoutHeight - seen.offsetTop - seen.height;
	return covered >= 1 ? Math.round(covered) : 0;
}

/** The parts of the window this reads and listens to. */
export type Watched = Pick<Window, 'addEventListener' | 'removeEventListener'> & {
	document: { documentElement: { clientHeight: number } };
	visualViewport: (Seen & EventTarget) | null;
};

/**
 * Tells `onchange` how much the keyboard covers, at once and whenever it may have changed: as the
 * visual viewport resizes or moves, or the window resizes. Returns a function that stops.
 */
export function watchKeyboard(window: Watched, onchange: (inset: number) => void): () => void {
	const seen = window.visualViewport;
	const measure = () => keyboardInset(window.document.documentElement.clientHeight, seen);
	let last = measure();
	onchange(last);
	const check = () => {
		const inset = measure();
		if (inset === last) return;
		last = inset;
		onchange(inset);
	};
	seen?.addEventListener('resize', check);
	seen?.addEventListener('scroll', check);
	window.addEventListener('resize', check);
	return () => {
		seen?.removeEventListener('resize', check);
		seen?.removeEventListener('scroll', check);
		window.removeEventListener('resize', check);
	};
}
