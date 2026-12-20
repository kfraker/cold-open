// Each element's look on the script page (story 2.2), from its script type: its indent and width,
// alignment, capitals and the blank lines before it. The page sets `--in` (one inch) and `--line`
// (one 12pt line), so these follow the page at any size. Capitals are shown, not typed: the text is
// saved as the writer typed it.
import { charactersPerLine, CHARACTERS_PER_INCH, type ScriptType } from '../script-type-schema.ts';

/** The CSS for a script type's elements, for elements inside `scope`. */
export function elementStyles(type: ScriptType, scope: string): string {
	const rules = type.elements.map((element) => {
		const selector = `${scope} [data-type="${element.id}"]`;
		if (element.kind === 'pageBreak') return `${selector} { margin: var(--line) 0 0; }`;
		const width = charactersPerLine(type, element) / CHARACTERS_PER_INCH;
		const declarations = [
			`margin: calc(var(--line) * ${element.spaceBefore}) 0 0 calc(var(--in) * ${element.left})`,
			`max-width: calc(var(--in) * ${width})`,
			`text-align: ${element.align}`,
			`text-transform: ${element.caps === 'upper' ? 'uppercase' : 'none'}`
		];
		return `${selector} { ${declarations.join('; ')}; }`;
	});
	// The first element starts at the top of the page.
	rules.push(`${scope} > :first-child { margin-top: 0; }`);
	return rules.join('\n');
}

/** An element's name in its script type, such as "Scene heading". */
export function elementName(type: ScriptType, id: string): string {
	return type.elements.find((element) => element.id === id)?.name ?? id;
}
