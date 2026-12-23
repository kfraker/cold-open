import { describe, expect, it } from 'vitest';
import {
	HOME_PATH,
	isOpenAuthPath,
	isApiPath,
	isPublicPath,
	needsWelcome,
	NOT_ALLOWED,
	returnPath,
	signInError,
	signInUrl,
	WELCOME_PATH,
	welcomeUrl
} from './sign-in';

describe('isPublicPath', () => {
	it('opens the sign-in page, the sign-in addresses and the sandbox-only pages', () => {
		for (const path of [
			'/sign-in',
			'/api/auth/callback/google',
			'/mockups',
			'/mockups/studio',
			'/bench/typing'
		])
			expect(isPublicPath(path), path).toBe(true);
	});

	it('keeps every other page private, including look-alike paths', () => {
		for (const path of ['/', '/projects', '/sign-out', '/sign-in-elsewhere', '/api', '/mockupsx'])
			expect(isPublicPath(path), path).toBe(false);
	});
});

describe('isApiPath', () => {
	it('is true for addresses for the app’s own code, such as saving a script (story 2.6)', () => {
		expect(isApiPath('/api/projects/1/script')).toBe(true);
		for (const path of ['/', '/projects/1', '/api', '/apiary'])
			expect(isApiPath(path), path).toBe(false);
	});
});

describe('isOpenAuthPath', () => {
	it("opens only Google's return address", () => {
		expect(isOpenAuthPath('/api/auth/callback/google')).toBe(true);
		for (const path of [
			'/api/auth/sign-up/email',
			'/api/auth/delete-user',
			'/api/auth/get-session',
			'/api/auth/callback/github',
			'/api/auth/callback/google/extra'
		])
			expect(isOpenAuthPath(path), path).toBe(false);
	});
});

describe('returnPath', () => {
	it('keeps a page on this site, with its query', () => {
		expect(returnPath('/projects?sort=title')).toBe('/projects?sort=title');
		expect(returnPath('/')).toBe('/');
	});

	it('never leaves the site', () => {
		for (const value of [
			'https://evil.example/',
			'//evil.example/',
			'/\\evil.example',
			'\\\\evil.example',
			'javascript:alert(1)',
			'evil.example',
			'/%2F%2Fevil.example'
		])
			expect(returnPath(value), value).toMatch(/^\/(?!\/)/);
		expect(returnPath('https://evil.example/')).toBe(HOME_PATH);
		expect(returnPath('//evil.example/')).toBe(HOME_PATH);
	});

	// Found in review: the check looked at the address before it was tidied up, and tidying these
	// gives `//evil.example`, which a browser reads as another site.
	it('never leaves the site after the address is tidied up', () => {
		for (const value of ['/.//evil.example', '/a/..//evil.example', '/%2e//evil.example'])
			expect(returnPath(value), value).toBe(HOME_PATH);
	});

	it('gives the project list when there is nothing to return to, or only the sign-in page', () => {
		for (const value of [null, undefined, '', '/sign-in', '/sign-in?returnTo=/x'])
			expect(returnPath(value), String(value)).toBe(HOME_PATH);
	});

	// Found in review: signing out after the session had run out went to the sign-in page, which
	// then came back to /sign-out with a page visit. That address only takes a form post, so the
	// writer got an error page.
	it('never comes back to sign-out, which only takes a form post', () => {
		for (const value of ['/sign-out', '/sign-out?x=1'])
			expect(returnPath(value), String(value)).toBe(HOME_PATH);
	});

	it('never comes back to the welcome screen, which sends the writer on to it', () => {
		for (const value of [WELCOME_PATH, '/welcome?returnTo=/welcome'])
			expect(returnPath(value), String(value)).toBe(HOME_PATH);
	});
});

describe('signInUrl', () => {
	it('remembers the page to come back to', () => {
		expect(signInUrl('/projects?sort=title')).toBe('/sign-in?returnTo=%2Fprojects%3Fsort%3Dtitle');
	});

	it('leaves out the project list, where sign-in goes anyway', () => {
		expect(signInUrl('/')).toBe('/sign-in');
		expect(signInUrl('//evil.example')).toBe('/sign-in');
	});
});

describe('welcomeUrl', () => {
	it('remembers the page the writer was going to, and leaves out the project list', () => {
		expect(welcomeUrl('/projects/1')).toBe('/welcome?returnTo=%2Fprojects%2F1');
		expect(welcomeUrl('/')).toBe('/welcome');
	});
});

describe('needsWelcome', () => {
	it('shows the welcome to a writer who has not chosen a look, opening a private page', () => {
		expect(needsWelcome(null, 'GET', '/')).toBe(true);
		expect(needsWelcome(undefined, 'GET', '/projects/1')).toBe(true);
	});

	it('never once a look is chosen, even one that is no longer a look', () => {
		for (const look of ['typewriter', 'retired-look'])
			expect(needsWelcome(look, 'GET', '/'), look).toBe(false);
	});

	it('lets form posts, public pages and the welcome screen itself through', () => {
		expect(needsWelcome(null, 'POST', '/sign-out')).toBe(false);
		expect(needsWelcome(null, 'GET', WELCOME_PATH)).toBe(false);
		expect(needsWelcome(null, 'GET', '/mockups/studio')).toBe(false);
	});
});

describe('signInError', () => {
	it('says nothing when there was no error', () => {
		expect(signInError(null)).toBeUndefined();
		expect(signInError('')).toBeUndefined();
	});

	it('explains a refused account, a cancelled sign-in, and anything else', () => {
		expect(signInError(NOT_ALLOWED)).toBe("This account doesn't have access.");
		expect(signInError('access_denied')).toBe('Sign-in was cancelled.');
		expect(signInError('state_not_found')).toBe("Sign-in didn't work. Please try again.");
	});
});
