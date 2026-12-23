import { expect, test, type Page } from '@playwright/test';
import { watchPage } from '../e2e/fixtures';
import { SLOW_CPU_RATE, TYPING_P95_MS, TYPING_PAGES } from './budget';
import { ms, report } from './summary';

// The typing benchmark (story 0.9), built from spike 0.S's. It types into a 150-page script at
// the start, middle and end, and measures each keystroke to the next screen paint.
// - Chromium at full speed fails the build when the 95th percentile is over the budget.
// - The same run with the CPU 4× slower (a budget laptop or mid-range phone) is reported in the
//   run summary, not enforced, as decided after the spike.
// - Since story 2.7 both save as the app does, to a quick fake server, each change kept on the
//   device before it's sent.
// - Both again while saving fails as if offline (story 2.6), so each change is kept on the device
//   as it's typed and never sent, are reported, not enforced.

interface Stats {
	keystrokes: number;
	p50: number;
	p95: number;
	max: number;
	samples: number[];
}

const SENTENCE = 'She waits by the door, keys in hand. Nobody comes. ';
const POSITIONS = [
	['start', 0.02],
	['middle', 0.5],
	['end', 0.98]
] as const;

/** One key every 30 ms: faster than most people type, as in the spike. */
const KEY_DELAY_MS = 30;

async function typeAt(page: Page, fraction: number): Promise<Stats> {
	await page.evaluate((f) => window.__typingBench.cursorAt(f), fraction);
	await page.evaluate(() => window.__typingBench.reset());
	// About 100 characters, then a character cue and a speech, as writers make them: Enter after
	// a speech gives action, Tab turns the empty action into a character, and Enter after the
	// character gives dialogue (story 2.3).
	await page.keyboard.type(SENTENCE + SENTENCE.slice(0, 49), { delay: KEY_DELAY_MS });
	await page.keyboard.press('Enter');
	await page.keyboard.press('Tab');
	await page.keyboard.type('MAREN', { delay: KEY_DELAY_MS });
	await page.keyboard.press('Enter');
	await page.keyboard.type('Not tonight.', { delay: KEY_DELAY_MS });
	// Let the last keystroke's paint be measured.
	await page.waitForTimeout(300);
	return page.evaluate(() => window.__typingBench.stats());
}

function percentile(values: number[], p: number): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

async function run(page: Page, saving = '') {
	await page.goto(`/bench/typing?pages=${TYPING_PAGES}${saving && `&saving=${saving}`}`);
	await expect(page.getByTestId('bench-status')).toContainText('loaded in', { timeout: 60_000 });
	const loadMs = await page.evaluate(() => window.__typingBench.loadMs);
	if (saving === 'offline') {
		// A first change, and the save after it fails: from then on each change is kept at once.
		await page.evaluate(() => window.__typingBench.cursorAt(0.5));
		await page.keyboard.type('.');
		await expect(page.getByTestId('bench-saving')).toHaveText('Saving: offline');
	}
	const positions: Record<string, Stats> = {};
	for (const [name, fraction] of POSITIONS) positions[name] = await typeAt(page, fraction);
	const all = Object.values(positions).flatMap((s) => s.samples);
	// Online, everything typed reached the fake server: saving was measured.
	if (saving === 'online')
		await expect(page.getByTestId('bench-saving')).toHaveText('Saving: saved', { timeout: 10_000 });
	// Offline, the changes were kept on the device as typed: the steps in its copy, to check.
	const keptSteps =
		saving === 'offline'
			? await page.evaluate(
					() =>
						new Promise<number>((resolve, reject) => {
							const open = indexedDB.open('cold-open');
							open.onerror = () => reject(open.error);
							open.onsuccess = () => {
								try {
									const get = open.result
										.transaction('unsent')
										.objectStore('unsent')
										.get(['bench', 'bench']);
									get.onerror = () => reject(get.error);
									get.onsuccess = () =>
										resolve((get.result as { steps: unknown[] } | undefined)?.steps.length ?? 0);
								} catch (error) {
									// Nothing was ever kept: the store isn't there.
									reject(error);
								}
							};
						})
				)
			: 0;
	return {
		keptSteps,
		loadMs,
		keystrokes: all.length,
		p50: percentile(all, 0.5),
		p95: percentile(all, 0.95),
		max: percentile(all, 1),
		// Each position's figures, without its raw samples (all are kept above, combined).
		positions: Object.fromEntries(
			Object.entries(positions).map(([name, s]) => [
				name,
				{ keystrokes: s.keystrokes, p50: s.p50, p95: s.p95, max: s.max }
			])
		),
		samples: all
	};
}

type Run = Awaited<ReturnType<typeof run>>;

function row(label: string, r: Run, limit: string) {
	const where = POSITIONS.map(([name]) => ms(r.positions[name].p95)).join(' / ');
	return `| ${label} | ${ms(r.p50)} | **${ms(r.p95)}** | ${ms(r.max)} | ${where} | ${ms(r.loadMs)} | ${limit} |`;
}

test('typing stays within budget in a 150-page script', async ({ browser }) => {
	test.slow();
	// Each page's problems, as they're found.
	const problems: string[][] = [];
	async function measure(slowCpu: boolean, saving = '') {
		const page = await browser.newPage();
		problems.push(watchPage(page));
		if (slowCpu) {
			const cdp = await page.context().newCDPSession(page);
			await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW_CPU_RATE });
		}
		const result = await run(page, saving);
		await page.close();
		return result;
	}
	const full = await measure(false, 'online');
	const throttled = await measure(true, 'online');
	const fullOffline = await measure(false, 'offline');
	const throttledOffline = await measure(true, 'offline');

	const passed = full.p95 <= TYPING_P95_MS;
	report(
		'typing',
		[
			`## Typing speed: ${passed ? 'within budget' : '**over budget**'}`,
			'',
			`Keystroke to next paint in a ${TYPING_PAGES}-page script, typing at the start, middle and end (${full.keystrokes} keystrokes per run).`,
			'',
			'| Chromium | 50th percentile | 95th percentile | Worst | 95th at start / middle / end | Script load | Limit |',
			'|---|---|---|---|---|---|---|',
			row('Full speed', full, `${TYPING_P95_MS} ms at the 95th percentile (enforced)`),
			row(`CPU ${SLOW_CPU_RATE}× slower`, throttled, 'Reported, not enforced'),
			row('Full speed, offline', fullOffline, 'Reported, not enforced'),
			row(`CPU ${SLOW_CPU_RATE}× slower, offline`, throttledOffline, 'Reported, not enforced'),
			'',
			'Every run saves as the app does, keeping each change on the device before it is sent. Offline: every save fails, so each change is kept and never sent.'
		].join('\n'),
		{
			budgetP95Ms: TYPING_P95_MS,
			pages: TYPING_PAGES,
			full,
			throttled,
			fullOffline,
			throttledOffline
		}
	);

	expect(problems.flat(), 'The page had errors').toEqual([]);
	// Offline, nearly every change was kept on the device: at least the last two positions' keys,
	// typed after the first save failed. Too few means saving wasn't measured.
	for (const run of [fullOffline, throttledOffline])
		expect(run.keptSteps, 'Changes kept on the device').toBeGreaterThanOrEqual(2 * 100);
	// About 120 keys at each of the three positions. Too few means the measuring broke.
	expect(full.keystrokes, 'Keystrokes measured').toBeGreaterThanOrEqual(3 * 100);
	expect(
		full.p95,
		`Typing at full speed: 95th percentile over the ${TYPING_P95_MS} ms budget`
	).toBeLessThanOrEqual(TYPING_P95_MS);
});
