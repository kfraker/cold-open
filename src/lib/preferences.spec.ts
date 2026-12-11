import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	COOKIES,
	DEFAULT_HTML_TAG,
	htmlTag,
	knownLook,
	preferenceCookie,
	readPreferences
} from './preferences';

const jar = (cookies: Record<string, string>) => (name: string) => cookies[name];

describe('readPreferences', () => {
	it('gives the defaults with no cookies: Typewriter, the device theme, both panels open', () => {
		expect(readPreferences(jar({}))).toEqual({
			look: 'typewriter',
			theme: 'system',
			navigator: 'open',
			details: 'open'
		});
	});

	it('reads each saved choice', () => {
		expect(
			readPreferences(
				jar({
					look: 'noir',
					theme: 'light',
					'panel-navigator': 'closed',
					'panel-details': 'closed'
				})
			)
		).toEqual({ look: 'noir', theme: 'light', navigator: 'closed', details: 'closed' });
		expect(readPreferences(jar({ theme: 'dark' })).theme).toBe('dark');
	});

	it('ignores anything it does not recognise', () => {
		expect(
			readPreferences(
				jar({ look: 'nope', theme: 'Light', 'panel-navigator': 'shut', 'panel-details': '' })
			)
		).toEqual({ look: 'typewriter', theme: 'system', navigator: 'open', details: 'open' });
	});
});

describe('knownLook', () => {
	it("keeps a look's id, and gives Typewriter for none or one that is no longer a look", () => {
		expect(knownLook('studio')).toBe('studio');
		for (const saved of [null, undefined, '', 'retired-look'])
			expect(knownLook(saved), String(saved)).toBe('typewriter');
	});
});

describe('htmlTag', () => {
	it('is app.html’s own tag for the defaults', () => {
		const html = readFileSync(new URL('../app.html', import.meta.url), 'utf8');
		expect(html).toContain(DEFAULT_HTML_TAG);
		expect(htmlTag({ look: 'typewriter', theme: 'system' })).toBe(DEFAULT_HTML_TAG);
	});

	it('names the look, and the theme only when one is chosen', () => {
		expect(htmlTag({ look: 'studio', theme: 'dark' })).toBe(
			'<html lang="en" data-look="studio" data-theme="dark">'
		);
		expect(htmlTag({ look: 'midnight', theme: 'system' })).toBe(
			'<html lang="en" data-look="midnight">'
		);
	});
});

describe('preferenceCookie', () => {
	it('keeps a choice for a year, site-wide, and Secure over HTTPS', () => {
		expect(preferenceCookie('look', 'noir', false)).toBe(
			'look=noir; Path=/; Max-Age=31536000; SameSite=Lax'
		);
		expect(preferenceCookie('navigator', 'closed', true)).toBe(
			`${COOKIES.navigator}=closed; Path=/; Max-Age=31536000; SameSite=Lax; Secure`
		);
	});
});
