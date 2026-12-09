import { describe, expect, it } from 'vitest';
import {
	parseAuthSecret,
	parseBaseUrl,
	parseGoogleClientId,
	parseGoogleClientSecret
} from './auth-settings';

const MISSING = 'Missing. Run `npm run auth:paste` to set it locally.';

describe('parseAuthSecret', () => {
	it('accepts 32 characters or more', () => {
		const secret = 'x'.repeat(32);
		expect(parseAuthSecret(secret)).toBe(secret);
	});

	it('refuses a missing or short secret, without repeating it', () => {
		expect(() => parseAuthSecret(undefined)).toThrow(MISSING);
		expect(() => parseAuthSecret('')).toThrow(MISSING);
		const short = 'short-secret-value';
		expect(() => parseAuthSecret(short)).toThrow('Too short: it must be at least 32 characters.');
		expect(() => parseAuthSecret(short)).not.toThrow(short);
	});
});

describe('parseBaseUrl', () => {
	it('accepts an https address, or http on this computer', () => {
		for (const value of [
			'https://coldopen.kfraker.dev',
			'https://cold-open-git-dev-kfraker.vercel.app',
			'http://localhost:5173',
			'http://127.0.0.1:4173'
		])
			expect(parseBaseUrl(value)).toBe(value);
	});

	it('refuses a missing value, or anything but a bare address', () => {
		expect(() => parseBaseUrl(undefined)).toThrow(MISSING);
		expect(() => parseBaseUrl('coldopen.kfraker.dev')).toThrow("Isn't an address");
		expect(() => parseBaseUrl('https://coldopen.kfraker.dev/')).toThrow('Must be just the address');
		expect(() => parseBaseUrl('https://coldopen.kfraker.dev/app')).toThrow(
			'Must be just the address'
		);
	});

	it('refuses plain http anywhere but this computer', () => {
		expect(() => parseBaseUrl('http://coldopen.kfraker.dev')).toThrow('Must start with https://');
	});
});

describe('parseGoogleClientId', () => {
	it("accepts Google's client ID format", () => {
		const id = '123456-abc_def.apps.googleusercontent.com';
		expect(parseGoogleClientId(id)).toBe(id);
	});

	it('refuses anything else', () => {
		expect(() => parseGoogleClientId(undefined)).toThrow(MISSING);
		expect(() => parseGoogleClientId('GOCSPX-abc')).toThrow("Isn't a Google client ID");
	});
});

describe('parseGoogleClientSecret', () => {
	it('accepts a value with no spaces', () => {
		expect(parseGoogleClientSecret('GOCSPX-abc123')).toBe('GOCSPX-abc123');
	});

	it('refuses a missing value or one with a space or line break, without repeating it', () => {
		expect(() => parseGoogleClientSecret('')).toThrow(MISSING);
		expect(() => parseGoogleClientSecret('GOCSPX-abc\n')).toThrow('Contains a space or line break');
		expect(() => parseGoogleClientSecret('GOCSPX-abc\n')).not.toThrow('GOCSPX');
	});
});
