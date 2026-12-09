import { describe, expect, it } from 'vitest';
import { isAllowed, parseAllowedEmails } from './allow-list';

describe('parseAllowedEmails', () => {
	it('reads emails separated by commas, spaces or line breaks, in lower case', () => {
		expect(
			parseAllowedEmails(' Writer@Example.com,partner@example.com\n third@example.com ')
		).toEqual(new Set(['writer@example.com', 'partner@example.com', 'third@example.com']));
	});

	it('is empty when the setting is missing, blank or holds no emails', () => {
		for (const value of [undefined, '', '  ', ',, ,', 'not-an-email'])
			expect(parseAllowedEmails(value).size, String(value)).toBe(0);
	});
});

describe('isAllowed', () => {
	const allowed = parseAllowedEmails('writer@example.com');

	it('allows a verified email on the list, ignoring case and spaces', () => {
		expect(isAllowed(allowed, { email: ' Writer@EXAMPLE.com', emailVerified: true })).toBe(true);
	});

	it("refuses an email that isn't on the list", () => {
		expect(isAllowed(allowed, { email: 'other@example.com', emailVerified: true })).toBe(false);
	});

	it("refuses an email Google hasn't verified, or with no verification at all", () => {
		expect(isAllowed(allowed, { email: 'writer@example.com', emailVerified: false })).toBe(false);
		expect(isAllowed(allowed, { email: 'writer@example.com' })).toBe(false);
	});

	it('refuses an account with no email', () => {
		expect(isAllowed(allowed, { email: null, emailVerified: true })).toBe(false);
		expect(isAllowed(allowed, { emailVerified: true })).toBe(false);
	});

	it('refuses everyone when the list is empty', () => {
		expect(isAllowed(new Set(), { email: 'writer@example.com', emailVerified: true })).toBe(false);
	});
});
