// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			preferences: import('#lib/preferences.ts').Preferences;
			/** Sign-in (story 1.2), for the sign-in and sign-out pages' server code. */
			auth: import('#lib/server/auth.ts').Auth;
			/** The signed-in writer, or null on the few pages open to anyone (sign-in.ts). */
			user: import('#lib/server/auth.ts').Auth['$Infer']['Session']['user'] | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
