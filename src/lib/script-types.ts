// The script types available so far (product brief: feature screenplay first; TV, stage play, audio
// drama and writers' own types in later epics). A project stores the type's id.

export const SCRIPT_TYPES = [
	{
		id: 'feature',
		name: 'Feature screenplay',
		summary: 'A film script in standard screenplay format, about a page a minute.'
	}
] as const;

/** A script type's name, for showing. An id that isn't known (yet) is shown as it is. */
export function scriptTypeName(id: string): string {
	return SCRIPT_TYPES.find((type) => type.id === id)?.name ?? id;
}
