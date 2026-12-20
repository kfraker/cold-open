// The script types available so far (product brief: feature screenplay first; TV, stage play, audio
// drama and writers' own types in later epics). Each is a definition in the script-type format
// (script-type-schema.ts), and a project stores the type's id. The tests check that every definition
// passes the format unchanged (the format refuses rather than tidies), so the app can use the JSON
// as it is, and the checker itself isn't sent to the browser.
import type { ScriptType } from './script-type-schema.ts';
import feature from './script-types/feature.json';

export const SCRIPT_TYPES: readonly ScriptType[] = [feature as ScriptType];

/** A script type's name, for showing. An id that isn't known (yet) is shown as it is. */
export function scriptTypeName(id: string): string {
	return scriptType(id)?.name ?? id;
}

/** A script type by its id, or undefined if there's none (yet). */
export function scriptType(id: string): ScriptType | undefined {
	return SCRIPT_TYPES.find((type) => type.id === id);
}
