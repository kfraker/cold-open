import { getContext } from 'svelte';
import { preferenceCookie, type Preferences } from '../preferences.ts';

/**
 * The writer's preferences while a page is open. Changing one saves it in its cookie and, for the
 * look and theme, updates `<html>` at once, so the whole app changes with no reload. The root
 * layout makes one per page load, from what the server read, and sets it as context:
 * never a module-level object, which the server would share between writers.
 */
export class PreferenceStore {
	look = $state('');
	theme = $state<Preferences['theme']>('system');
	navigator = $state<Preferences['navigator']>('open');
	details = $state<Preferences['details']>('open');

	constructor(initial: Preferences) {
		this.look = initial.look;
		this.theme = initial.theme;
		this.navigator = initial.navigator;
		this.details = initial.details;
	}

	set<K extends keyof Preferences>(key: K, value: Preferences[K]) {
		(this as Preferences)[key] = value;
		document.cookie = preferenceCookie(key, value, location.protocol === 'https:');
		const html = document.documentElement;
		if (key === 'look') html.dataset.look = value;
		if (key === 'theme') {
			if (value === 'system') delete html.dataset.theme;
			else html.dataset.theme = value;
		}
	}
}

/** The context key. The root layout sets it; a unit test can give a component its own store. */
export const PREFERENCES = Symbol('preferences');
export const getPreferences = () => getContext<PreferenceStore>(PREFERENCES);
