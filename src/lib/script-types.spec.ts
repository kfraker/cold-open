import { describe, expect, it } from 'vitest';
import { scriptTypeName } from './script-types.ts';

describe('script type names', () => {
	it('names the known types, and shows an unknown id as it is', () => {
		expect(scriptTypeName('feature')).toBe('Feature screenplay');
		expect(scriptTypeName('radio-play')).toBe('radio-play');
	});
});
