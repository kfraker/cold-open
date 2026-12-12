// "Edited ..." on the project list (story 1.5): how long ago, while that's short, then the date.
// Calendar days are counted in the writer's time zone, which only the browser knows, so the server
// draws the page in UTC and the browser redraws it in its own zone once it starts.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const LOCALE = 'en-US';
const ago = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'always' });

// Making a date formatter is slow, and every card's date is redrawn each minute, so each one is
// made once per time zone and kept (found in review, PR #47).
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
	const key = JSON.stringify([timeZone, options]);
	let made = formatters.get(key);
	if (!made)
		formatters.set(key, (made = new Intl.DateTimeFormat(LOCALE, { timeZone, ...options })));
	return made;
}

/** The calendar day `when` falls on in `timeZone`, as a count of days. */
function day(when: Date, timeZone: string): number {
	const parts = formatter(timeZone, {
		year: 'numeric',
		month: 'numeric',
		day: 'numeric'
	}).formatToParts(when);
	const part = (type: string) => Number(parts.find((p) => p.type === type)!.value);
	return Date.UTC(part('year'), part('month') - 1, part('day')) / (24 * HOUR);
}

/**
 * When something was last edited, as of `now`, to follow "Edited": "just now", "5 minutes ago",
 * "3 hours ago" (earlier today), "yesterday", "4 days ago" (within the week), then "Dec 3", with
 * the year if it isn't this one.
 */
export function lastEdited(when: Date, now: Date, timeZone: string): string {
	const since = now.getTime() - when.getTime();
	// A clock a little ahead of the server's can put an edit just made in the future.
	if (since < MINUTE) return 'just now';
	if (since < HOUR) return ago.format(-Math.floor(since / MINUTE), 'minute');
	const days = day(now, timeZone) - day(when, timeZone);
	if (days === 0) return ago.format(-Math.floor(since / HOUR), 'hour');
	if (days === 1) return 'yesterday';
	if (days < 7) return ago.format(-days, 'day');
	const year = formatter(timeZone, { year: 'numeric' });
	const sameYear = year.format(when) === year.format(now);
	return formatter(
		timeZone,
		sameYear
			? { month: 'short', day: 'numeric' }
			: { month: 'short', day: 'numeric', year: 'numeric' }
	).format(when);
}

/** The full date and time, such as "Dec 3, 2026, 4:15 PM". */
export function fullDate(when: Date, timeZone: string): string {
	return formatter(timeZone, { dateStyle: 'medium', timeStyle: 'short' })
		.format(when)
		.replace(' at ', ', ');
}
