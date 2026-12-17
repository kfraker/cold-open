// Recently deleted (story 1.8): a deleted project can be restored for 30 days, then it's gone and
// the daily cleanup removes it for good. Shared by the server, which decides what's still
// restorable, and the pages, which say how long is left.

/** How many days a deleted project can be restored. */
export const TRASH_DAYS = 30;

const DAY = 24 * 60 * 60 * 1000;

/**
 * How many days are left to restore a project deleted at `deletedAt`, as of `now`: 30 just after
 * it's deleted, and 1 on its last day. 0 once the time is up.
 */
export function daysLeft(deletedAt: Date, now: Date): number {
	const left = deletedAt.getTime() + TRASH_DAYS * DAY - now.getTime();
	return left > 0 ? Math.ceil(left / DAY) : 0;
}

/**
 * What a writer sees when a project they chose to restore can't be: its 30 days ran out while the
 * page was open, or it was restored already, in another tab.
 */
export const cantRestoreText = (title: string) =>
	`Couldn't restore ${title}. It may be back already, or its ${TRASH_DAYS} days have run out.`;

/** "27 days left", or "1 day left" on the last day. */
export const daysLeftText = (days: number) => (days === 1 ? '1 day left' : `${days} days left`);
