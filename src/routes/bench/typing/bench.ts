// The typing benchmark's sample script and measurements (story 0.9), loaded only by the test page.
//
// Since story 2.3 the page types into the real script editor (`ScriptEditor`), with the feature
// screenplay's elements, styles, and Enter and Tab rules, so the benchmark measures what writers
// use.

import type { Editor, JSONContent } from '@tiptap/core';
import { estimatePages, sampleScript, type ElementType } from '#lib/bench/sample-script.ts';

/** The sample script's elements as the feature screenplay's. */
const ELEMENT_IDS: Record<ElementType, string> = {
	scene: 'sceneHeading',
	action: 'action',
	character: 'character',
	parenthetical: 'parenthetical',
	dialogue: 'dialogue',
	transition: 'transition'
};

const latencies: number[] = [];

// Keystroke to next paint. requestAnimationFrame runs just before the browser paints, and a
// timeout set from it runs just after, so the gap from the keydown is what the writer waits.
document.addEventListener(
	'keydown',
	() => {
		const start = performance.now();
		requestAnimationFrame(() => setTimeout(() => latencies.push(performance.now() - start), 0));
	},
	true
);

function percentile(values: number[], p: number): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

/** A sample script of about `pages` pages, as the editor's document. */
export function sampleContent(pages: number) {
	const script = sampleScript(pages);
	const content: JSONContent = {
		type: 'doc',
		content: script.map((element) => ({
			type: 'element',
			attrs: { type: ELEMENT_IDS[element.type] },
			content: [{ type: 'text', text: element.text }]
		}))
	};
	return { content, elements: script.length, pages: estimatePages(script) };
}

/** Exposes the benchmark's controls for the editor, until the returned function is called. */
export function exposeControls(editor: Editor, loadMs: number): () => void {
	const controls = {
		loadMs,
		/** Puts the cursor at the end of the first speech at or after a fraction of the script. */
		cursorAt(fraction: number) {
			const target = Math.floor(editor.state.doc.childCount * fraction);
			let position = -1;
			editor.state.doc.forEach((node, offset, index) => {
				if (position === -1 && index >= target && node.attrs.type === 'dialogue')
					position = offset + node.nodeSize - 1;
			});
			if (position === -1) throw new Error(`No speech after ${fraction} of the script.`);
			editor.chain().focus().setTextSelection(position).scrollIntoView().run();
		},
		reset() {
			latencies.length = 0;
		},
		stats() {
			return {
				keystrokes: latencies.length,
				p50: percentile(latencies, 0.5),
				p95: percentile(latencies, 0.95),
				max: percentile(latencies, 1),
				samples: [...latencies]
			};
		}
	};
	Object.assign(window, { __typingBench: controls });
	return () => {
		if (window.__typingBench === controls) Reflect.deleteProperty(window, '__typingBench');
	};
}
