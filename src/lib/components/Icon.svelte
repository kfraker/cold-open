<script lang="ts" module>
	// The interface's icons: 24-unit line drawings in the text colour. Each is a list of paths.
	const FRAME = 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z';
	export const ICONS = {
		navigator: [FRAME, 'M9 4v16'],
		details: [FRAME, 'M15 4v16'],
		'zoom-out': ['M5 12h14'],
		'zoom-in': ['M5 12h14M12 5v14'],
		sun: [
			'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
			'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'
		],
		moon: ['M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z'],
		// Three dots in a row: more actions (story 1.7).
		more: [
			'M6 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM20 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z'
		],
		// A question mark in a circle: help (story 2.4).
		help: [
			'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
			'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01'
		],
		// A small arrow pointing down: a menu opens below (story 2.4).
		'chevron-down': ['M6 9l6 6 6-6'],
		// Curved arrows, back and forward: undo and redo (story 2.8).
		undo: ['M9 14L4 9l5-5', 'M4 9h11a5 5 0 0 1 0 10h-4'],
		redo: ['M15 14l5-5-5-5', 'M20 9H9a5 5 0 0 0 0 10h4'],
		// Tab's arrow to a stop, for the phone toolbar's Next (story 2.9).
		next: ['M4 12h13', 'M12 7l5 5-5 5', 'M20 5v14'],
		// Two sliders.
		settings: [
			'M4 7h9M17 7h3M4 17h3M11 17h9',
			'M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z'
		],
		// Bold, italic and underline (story 2.11).
		bold: ['M6 12h9a4 4 0 0 1 0 8H6V4h7a4 4 0 0 1 0 8'],
		italic: ['M19 4h-9', 'M14 20H5', 'M15 4L9 20'],
		underline: ['M6 4v6a6 6 0 0 0 12 0V4', 'M4 20h16'],
		// A letter with a mark under it: the phone toolbar's Text style menu (story 2.11), which
		// holds Bold, Italic and Underline where three buttons would crowd the narrowest phone.
		style: ['M5 19L10 5L15 19', 'M7 14h6', 'M4 21h12']
	} as const;
	export type IconName = keyof typeof ICONS;
</script>

<script lang="ts">
	// Decorative: the button or link around an icon gives it its name.
	let { name }: { name: IconName } = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true" data-icon={name}>
	{#each ICONS[name] as d (d)}<path {d} />{/each}
</svg>

<style>
	svg {
		display: block;
		width: 1.25rem;
		height: 1.25rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.75;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
