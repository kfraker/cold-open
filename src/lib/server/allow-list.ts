// Who may sign in (story 1.2, threat T2 in docs/security.md). ALLOWED_EMAILS lists the owner and
// their writing partner, separated by commas, spaces or line breaks. It's checked on every sign-in
// and every request, so removing an email ends that writer's access at their next click. A missing
// or empty setting lets no one in: the safe way to fail.

/** The emails in an ALLOWED_EMAILS value, in lower case. Empty if it's missing or blank. */
export function parseAllowedEmails(value: string | undefined): Set<string> {
	return new Set(
		(value ?? '')
			.split(/[\s,]+/)
			.map((email) => email.trim().toLowerCase())
			.filter((email) => email.includes('@'))
	);
}

/**
 * Whether an account may sign in. Its email must be on the list (ignoring case), and Google must
 * have verified that the account owns it, so nobody can sign in by claiming someone else's address.
 */
export function isAllowed(
	allowed: Set<string>,
	account: { email?: string | null; emailVerified?: boolean | null }
): boolean {
	return (
		account.emailVerified === true &&
		typeof account.email === 'string' &&
		allowed.has(account.email.trim().toLowerCase())
	);
}
