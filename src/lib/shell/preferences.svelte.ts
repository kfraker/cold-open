import { getContext } from 'svelte';
import { LOOK_PATH, preferenceCookie, type Preferences } from '../preferences.ts';

/**
 * The writer's preferences while a page is open. Changing one saves it in its cookie and, for the
 * look and theme, updates `<html>` at once, so the whole app changes with no reload. The root
 * layout makes one per page load, from what the server read, and sets it as context:
 * never a module-level object, which the server would share between writers.
 *
 * Signed in (`account`), a look is saved to the writer's account as well, so their other devices
 * get it too (story 1.3). If that save fails, say offline, the cookie still keeps it on this device.
 * Saves go one at a time, and a look chosen while one is under way waits and replaces any other
 * waiting, so arrowing through the looks can't leave one passed over saved last.
 */
export class PreferenceStore {
	look = $state('');
	theme = $state<Preferences['theme']>('system');
	navigator = $state<Preferences['navigator']>('open');
	details = $state<Preferences['details']>('open');

	#account: boolean;
	/** The look waiting to be saved to the account, if any. */
	#unsaved: string | null = null;
	#saving = false;

	constructor(initial: Preferences, { account = false }: { account?: boolean } = {}) {
		this.#account = account;
		this.look = initial.look;
		this.theme = initial.theme;
		this.navigator = initial.navigator;
		this.details = initial.details;
	}

	set<K extends keyof Preferences>(key: K, value: Preferences[K]) {
		(this as Preferences)[key] = value;
		document.cookie = preferenceCookie(key, value, location.protocol === 'https:');
		const html = document.documentElement;
		if (key === 'look') {
			html.dataset.look = value;
			if (this.#account) this.#saveLook(value);
		}
		if (key === 'theme') {
			if (value === 'system') delete html.dataset.theme;
			else html.dataset.theme = value;
		}
	}

	async #saveLook(look: string) {
		this.#unsaved = look;
		if (this.#saving) return;
		this.#saving = true;
		while (this.#unsaved) {
			const next = this.#unsaved;
			this.#unsaved = null;
			// A form post, which SvelteKit refuses when it comes from another site.
			await fetch(LOOK_PATH, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body: `look=${encodeURIComponent(next)}`
			}).catch(() => {});
		}
		this.#saving = false;
	}
}

/** The context key. The root layout sets it; a unit test can give a component its own store. */
export const PREFERENCES = Symbol('preferences');
export const getPreferences = () => getContext<PreferenceStore>(PREFERENCES);
