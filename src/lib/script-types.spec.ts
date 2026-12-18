import { describe, expect, it } from 'vitest';
import { checkScriptType } from './script-type-schema.ts';
import { SCRIPT_TYPES, scriptTypeName } from './script-types.ts';

describe('script types', () => {
	it.each(SCRIPT_TYPES.map((type) => [type.name, type]))(
		'%s passes the format check',
		(_, type) => {
			expect(checkScriptType(type)).toEqual({ ok: true, type });
		}
	);

	it('names the known types, and shows an unknown id as it is', () => {
		expect(scriptTypeName('feature')).toBe('Feature screenplay');
		expect(scriptTypeName('radio-play')).toBe('radio-play');
	});
});
