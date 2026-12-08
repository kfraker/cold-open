// The flow coverage baseline file, written the way Prettier formats it, so `npm run lint` passes
// straight after `npm run flows:update`. Prettier puts a short list on one line, so plain
// JSON.stringify output fails the formatting check.
import { format, resolveConfig } from 'prettier';

export const BASELINE = 'e2e/flow-baseline.json';

/** The baseline file's text for these covered flow-device pairs. */
export async function baselineText(covered: string[]): Promise<string> {
	const options = { ...(await resolveConfig(BASELINE)), filepath: BASELINE };
	// Indented input keeps the object open on its own lines; Prettier then decides the list.
	return format(JSON.stringify({ covered }, null, 2), options);
}
