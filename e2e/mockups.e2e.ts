// Story 0.10: the design mockups. Each look works in both themes on every browser and phone, passes
// the accessibility check in both, and its side panels open and close (as drawers on phones).
import { LOOKS, findLook } from '../src/lib/design/looks.ts';
import { axeViolations, expect, test } from './fixtures';
import type { Page } from '@playwright/test';

/** Opens a mockup and waits until its script runs, so clicks and keys reach the page's code. */
async function openMockup(page: Page, url: string) {
	await page.goto(url);
	await expect(page.getByTestId('mockup')).toHaveClass(/\bready\b/);
}

test('the mockup index links to every look', async ({ page }) => {
	await page.goto('/mockups');
	for (const style of LOOKS) {
		await expect(page.getByRole('link', { name: style.name, exact: true })).toBeVisible();
	}
});

test('on a phone, every look is one tap away in the switcher', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'The switcher scrolls sideways on phones');
	await openMockup(page, '/mockups/typewriter');
	const switcher = page.getByRole('navigation', { name: 'Mockups' });
	// One line, not a stack of wrapped rows pushing the script down.
	expect((await switcher.boundingBox())!.height).toBeLessThan(48);
	const last = switcher.getByRole('link', { name: LOOKS.at(-1)!.name });
	await last.scrollIntoViewIfNeeded();
	await last.click();
	await expect(page).toHaveURL(new RegExp(`/mockups/${LOOKS.at(-1)!.id}$`));
});

test('on a phone, the switcher shows there are more looks to swipe to', async ({
	page,
	isMobile
}) => {
	test.skip(!isMobile, 'The switcher scrolls sideways on phones');
	await openMockup(page, '/mockups/typewriter');
	const list = page.getByRole('navigation', { name: 'Mockups' }).getByRole('list');
	// The list fades out at its right edge instead of cutting a name off with no hint.
	const mask = await list.evaluate((ul) => {
		const css = getComputedStyle(ul);
		return css.maskImage || css.getPropertyValue('-webkit-mask-image');
	});
	expect(mask).toContain('gradient');
	// Scrolled to the end, the last look clears the fade.
	await list.evaluate((ul) => (ul.scrollLeft = ul.scrollWidth));
	const last = list.getByRole('link', { name: LOOKS.at(-1)!.name });
	const listBox = (await list.boundingBox())!;
	const lastBox = (await last.boundingBox())!;
	expect(lastBox.x + lastBox.width).toBeLessThanOrEqual(listBox.x + listBox.width - 16);
});

test.describe('an unknown look', () => {
	test.use({ expectedProblems: [/^HTTP 404: .*\/mockups\/nope$/] });

	test('answers "not found"', async ({ page }) => {
		const response = await page.goto('/mockups/nope');
		expect(response?.status()).toBe(404);
		// The app's own error page, with a title (the built-in one had none).
		await expect(page).toHaveTitle('Page not found · Cold Open');
		await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
	});
});

for (const style of LOOKS) {
	test(`${style.name}: both themes pass the accessibility check`, async ({ page }) => {
		await openMockup(page, `/mockups/${style.id}?theme=dark`);
		const mockup = page.getByTestId('mockup');
		await expect(mockup).toHaveAttribute('data-theme', 'dark');
		await expect(page.getByRole('heading', { level: 1, name: 'Low Tide' })).toBeVisible();
		await expect(page.getByRole('article', { name: 'Script, page 12' })).toContainText(
			"INT. HARBOR MASTER'S OFFICE - NIGHT"
		);
		expect(await axeViolations(page), 'Dark theme').toEqual([]);

		await page.getByRole('button', { name: 'Switch to light theme' }).click();
		await expect(mockup).toHaveAttribute('data-theme', 'light');
		// The fixture checks the light theme when the test ends.
	});
}

test('switching looks keeps the theme', async ({ page }) => {
	await openMockup(page, '/mockups/studio?theme=light');
	await page.getByRole('link', { name: 'Minimalist' }).click();
	await expect(page).toHaveURL(/\/mockups\/minimal\?theme=light$/);
	await expect(page.getByTestId('mockup')).toHaveAttribute('data-theme', 'light');
});

test('the side panels open and close', async ({ page, isMobile }) => {
	await openMockup(page, '/mockups/studio');
	const navButton = page.getByRole('button', { name: 'Navigator' });
	const navigator = page.getByRole('complementary', { name: 'Navigator' });
	const details = page.getByRole('complementary', { name: 'Details' });

	if (isMobile) {
		// Phones: both panels start closed and open as drawers, one at a time.
		await expect(navigator).toBeHidden();
		await expect(details).toBeHidden();
		await navButton.click();
		await expect(navigator).toBeVisible();
		await expect(navButton).toHaveAttribute('aria-expanded', 'true');
		await page.getByRole('button', { name: 'Details' }).click();
		await expect(details).toBeVisible();
		await expect(navigator).toBeHidden();
		await page.keyboard.press('Escape');
		await expect(details).toBeHidden();
		// The phone element bar replaces the toolbar's element picker.
		const bar = page.getByRole('group', { name: 'Element' });
		await bar.getByRole('button', { name: 'Action' }).click();
		await expect(bar.getByRole('button', { name: 'Action' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
	} else {
		// Desktop: both panels start open and collapse.
		await expect(navigator).toBeVisible();
		await expect(details).toBeVisible();
		await navButton.click();
		await expect(navigator).toBeHidden();
		await expect(navButton).toHaveAttribute('aria-expanded', 'false');
		await navButton.click();
		await expect(navigator).toBeVisible();
	}

	await navButton.click();
	if (!isMobile) await navButton.click();
	await navigator.getByRole('button', { name: 'Characters' }).click();
	await expect(navigator).toContainText('Teddy Voss');
});

test('the theme survives a reload and the back button', async ({ page }) => {
	await openMockup(page, '/mockups/studio?theme=dark');
	const mockup = page.getByTestId('mockup');
	await page.getByRole('link', { name: 'Minimalist' }).click();
	await expect(page).toHaveURL(/\/mockups\/minimal\?theme=dark$/);
	await page.getByRole('button', { name: 'Switch to light theme' }).click();
	await expect(page).toHaveURL(/\/mockups\/minimal\?theme=light$/);
	await page.reload();
	await expect(mockup).toHaveClass(/\bready\b/);
	await expect(mockup).toHaveAttribute('data-theme', 'light');
	// Back to the first look, whose URL still says dark.
	await page.goBack();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=dark$/);
	await expect(mockup).toHaveAttribute('data-theme', 'dark');
});

test('Back after the theme toggle shows the theme in the address', async ({ page, isMobile }) => {
	const mockup = page.getByTestId('mockup');
	// Toggle, go to another look, come back: no reload in between.
	await openMockup(page, '/mockups/studio?theme=dark');
	await page.getByRole('button', { name: 'Switch to light theme' }).click();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=light$/);
	await page.getByRole('link', { name: 'Minimalist' }).click();
	await expect(page).toHaveURL(/\/mockups\/minimal\?theme=light$/);
	await page.goBack();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=light$/);
	await expect(mockup).toHaveAttribute('data-theme', 'light');

	// Jump to a scene, toggle, go back over the jump.
	await openMockup(page, '/mockups/studio?theme=dark');
	if (isMobile) await page.getByRole('button', { name: 'Navigator' }).click();
	await page
		.locator('#navigator')
		.getByRole('link', { name: /EXT\. BREAKWATER/ })
		.click();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=dark#scene-15$/);
	await page.getByRole('button', { name: 'Switch to light theme' }).click();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=light#scene-15$/);
	await page.goBack();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=dark$/);
	await expect(mockup).toHaveAttribute('data-theme', 'dark');
});

test.describe('on a device set to light', () => {
	test.use({ colorScheme: 'light' });

	test('an unrecognised theme in the URL follows the device', async ({ page }) => {
		await openMockup(page, '/mockups/minimal?theme=Light');
		await expect(page.getByTestId('mockup')).toHaveAttribute('data-theme', 'light');
	});

	test.describe('before the page script runs', () => {
		// axe needs the page to run scripts; the same page passes it in the tests above. Chromium
		// reports its blocked script preloads as failed requests.
		test.use({
			javaScriptEnabled: false,
			axe: false,
			expectedProblems: [/^Request failed: .*\/_app\/immutable\/.*\.js \(csp\)$/]
		});

		test('the first paint already has the right theme and layout', async ({ page, isMobile }) => {
			await page.goto('/mockups/studio');
			const workspace = findLook('studio')!
				.light.workspace.match(/\w\w/g)!
				.map((h) => parseInt(h, 16));
			await expect(page.getByTestId('mockup')).toHaveCSS(
				'background-color',
				`rgb(${workspace.join(', ')})`
			);
			// Phones never flash the desktop panels.
			const panels = page.locator('aside');
			if (isMobile) await expect(panels).toHaveCount(2, { timeout: 0 });
			for (const panel of await panels.all()) {
				if (isMobile) await expect(panel).toBeHidden();
				else await expect(panel).toBeVisible();
			}
			// The device's theme isn't known here, so nothing claims one.
			await expect(page.getByTestId('mockup')).not.toHaveAttribute('data-theme');
			await expect(page.getByTestId('theme-toggle')).toHaveAccessibleName('Switch theme');
			await expect(page.getByRole('link', { name: 'Minimalist' })).toHaveAttribute(
				'href',
				/\/mockups\/minimal$/
			);
		});
	});
});

test('phone drawers stay in view, take focus and give it back', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'Drawers are for phones and narrow windows');
	await openMockup(page, '/mockups/studio');
	const navButton = page.getByRole('button', { name: 'Navigator' });
	const navigator = page.locator('#navigator');

	// Scrolled to the end of the script, the drawer still opens in view.
	await page.locator('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));
	await navButton.click();
	await expect(navigator).toBeFocused();
	await expect(navigator.getByRole('button', { name: 'Scenes' })).toBeInViewport();
	// Everything behind the drawer is out of reach except the two panel buttons.
	for (const behind of ['main', 'nav.switcher', '.element-picker', '[data-testid="theme-toggle"]'])
		await expect(page.locator(behind)).toHaveAttribute('inert', '');
	// The device switching theme (test browsers start light) leaves the drawer open.
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(page.getByTestId('mockup')).toHaveAttribute('data-theme', 'dark');
	await expect(navigator).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(navigator).toBeHidden();
	await expect(navButton).toBeFocused();

	// Scenes off the mockup page aren't links; one that is closes the drawer and focuses the scene.
	await navButton.click();
	await expect(navigator.getByRole('link', { name: /EXT\. FISH MARKET/ })).toHaveCount(0);
	await navigator.getByRole('link', { name: /EXT\. BREAKWATER/ }).click();
	await expect(navigator).toBeHidden();
	await expect(page.locator('main')).not.toHaveAttribute('inert');
	await expect(page.locator('#scene-15')).toBeFocused();

	// Opening a scene in a new tab leaves this one as it was.
	await navButton.click();
	await navigator
		.getByRole('link', { name: /EXT\. BREAKWATER/ })
		.click({ modifiers: ['ControlOrMeta'] });
	await expect(navigator).toBeVisible();
});

test('a drawer opened from the keyboard shows where focus is', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'Drawers are for phones and narrow windows');
	await openMockup(page, '/mockups/studio');
	await page.getByRole('button', { name: 'Navigator' }).focus();
	await page.keyboard.press('Enter');
	const navigator = page.locator('#navigator');
	await expect(navigator).toBeFocused();
	await expect(navigator).toHaveCSS('outline-style', 'solid');
});

test('the theme toggle keeps the scene in the address', async ({ page }) => {
	await openMockup(page, '/mockups/studio?theme=dark#scene-15');
	await page.getByRole('button', { name: 'Switch to light theme' }).click();
	await expect(page).toHaveURL(/\/mockups\/studio\?theme=light#scene-15$/);
});

// A regression check: the summary line is hidden on short screens.
test('a phone held sideways still has room for the script', async ({ page }) => {
	await page.setViewportSize({ width: 740, height: 360 });
	await openMockup(page, '/mockups/studio');
	const script = await page.locator('main').boundingBox();
	expect(script!.height).toBeGreaterThanOrEqual(150);
});

// A look changes colours only: every button, panel and the page sit in the same place in each.
test('every look has the same layout', async ({ page, isMobile }) => {
	const parts = [
		'header.topbar',
		'[aria-label="Navigator"]',
		'[data-testid="theme-toggle"]',
		'main',
		'article.page',
		'#scene-15'
	];
	const layoutOf = async (id: string) => {
		await openMockup(page, `/mockups/${id}?theme=dark`);
		return Promise.all(parts.map((part) => page.locator(part).first().boundingBox()));
	};
	// Also the in-between desktop widths, where a longer summary could wrap the switcher.
	const widths = isMobile ? [undefined] : [undefined, 900, 940, 980, 1020];
	for (const width of widths) {
		if (width) await page.setViewportSize({ width, height: 800 });
		const typewriter = await layoutOf('typewriter');
		for (const style of LOOKS.slice(1)) {
			expect(await layoutOf(style.id), `${style.name} at ${width ?? 'default'}px`).toEqual(
				typewriter
			);
		}
	}
});

test.describe('page zoom', () => {
	test('zooms in and out in steps, scrolls when wider than the window, and fits the width', async ({
		page,
		isMobile
	}) => {
		test.skip(isMobile, 'Phones pinch to zoom instead');
		await page.setViewportSize({ width: 1600, height: 900 });
		await openMockup(page, '/mockups/typewriter');
		const zoom = page.getByRole('group', { name: 'Zoom' });
		const level = page.getByTestId('zoom-level');
		const zoomIn = zoom.getByRole('button', { name: 'Zoom in' });
		const zoomOut = zoom.getByRole('button', { name: 'Zoom out' });
		const frame = page.locator('.page-frame');
		const main = page.locator('main');
		const widthOf = async () => (await frame.boundingBox())!.width;

		// Room for the whole page: actual size, 8.5in at 96 pixels to the inch.
		await expect(level).toHaveText('100%');
		expect(await widthOf()).toBe(816);

		await zoomIn.click();
		await expect(level).toHaveText('110%');
		expect(await widthOf()).toBeCloseTo(897.6, 0);

		// At the top step the page is wider than the workspace, which scrolls sideways.
		for (const step of ['125%', '150%', '175%', '200%']) {
			await zoomIn.click();
			await expect(level).toHaveText(step);
		}
		await expect(level).toHaveText('200%');
		await expect(zoomIn).toBeDisabled();
		expect(await main.evaluate((m) => m.scrollWidth > m.clientWidth)).toBe(true);

		for (const step of ['175%', '150%', '125%', '110%', '100%', '90%', '75%', '67%', '50%']) {
			await zoomOut.click();
			await expect(level).toHaveText(step);
		}
		await expect(level).toHaveText('50%');
		await expect(zoomOut).toBeDisabled();
		expect(await widthOf()).toBe(408);

		// Fit width fills the workspace, and pressing it again goes back to actual size.
		const fit = zoom.getByRole('button', { name: 'Fit width' });
		await fit.click();
		await expect(fit).toHaveAttribute('aria-pressed', 'true');
		const room = await main.evaluate((m) => {
			const css = getComputedStyle(m);
			return m.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
		});
		expect(await widthOf()).toBeCloseTo(room, 0);
		await expect(level).not.toHaveText('100%');
		await fit.click();
		await expect(fit).toHaveAttribute('aria-pressed', 'false');
		await expect(level).toHaveText('100%');
	});

	test('a narrow window shows how far the page has shrunk, and zooms from there', async ({
		page,
		isMobile
	}) => {
		test.skip(isMobile, 'Phones pinch to zoom instead');
		await page.setViewportSize({ width: 1280, height: 800 });
		await openMockup(page, '/mockups/typewriter');
		const level = page.getByTestId('zoom-level');
		const shown = parseInt((await level.textContent())!);
		expect(shown).toBeLessThan(100);
		await page.getByRole('button', { name: 'Zoom in' }).click();
		await expect.poll(async () => parseInt((await level.textContent())!)).toBeGreaterThan(shown);
	});

	test('Fit width stops at the top step on a very wide screen', async ({ page, isMobile }) => {
		test.skip(isMobile, 'Phones pinch to zoom instead');
		await page.setViewportSize({ width: 2560, height: 1000 });
		await openMockup(page, '/mockups/typewriter');
		await page.getByRole('button', { name: 'Fit width' }).click();
		const level = page.getByTestId('zoom-level');
		await expect(level).toHaveText('200%');
		expect((await page.locator('.page-frame').boundingBox())!.width).toBe(1632);
	});

	test('narrowing the window to phone width undoes the zoom', async ({ page, isMobile }) => {
		test.skip(isMobile, 'Phones pinch to zoom instead');
		await page.setViewportSize({ width: 1600, height: 900 });
		await openMockup(page, '/mockups/typewriter');
		const level = page.getByTestId('zoom-level');
		const zoomIn = page.getByRole('button', { name: 'Zoom in' });
		for (const step of ['110%', '125%', '150%', '175%', '200%']) {
			await zoomIn.click();
			await expect(level).toHaveText(step);
		}
		// The zoom control is hidden at phone width, so the zoom can't stay stuck on.
		await page.setViewportSize({ width: 390, height: 844 });
		const main = page.locator('main');
		await expect.poll(() => main.evaluate((m) => m.scrollWidth <= m.clientWidth)).toBe(true);
		await page.setViewportSize({ width: 1600, height: 900 });
		await expect(level).toHaveText('100%');
	});

	test('screen readers hear the zoom level only when it is changed', async ({ page, isMobile }) => {
		test.skip(isMobile, 'Phones pinch to zoom instead');
		await page.setViewportSize({ width: 1600, height: 900 });
		await openMockup(page, '/mockups/typewriter');
		const zoom = page.getByRole('group', { name: 'Zoom' });
		const level = page.getByTestId('zoom-level');
		const announcer = zoom.locator('[aria-live]');
		await expect(announcer).toHaveCount(1);
		// Narrowing the window changes the size shown, but says nothing.
		await page.setViewportSize({ width: 1280, height: 800 });
		await expect(level).not.toHaveText('100%');
		await expect(announcer).toHaveText('');
		await zoom.getByRole('button', { name: 'Zoom in' }).click();
		// It says the new level, the same one the control now shows.
		await expect(announcer).toHaveText(/^Zoom \d+%$/);
		await expect(level).toHaveText((await announcer.textContent())!.replace('Zoom ', ''));
		await zoom.getByRole('button', { name: 'Fit width' }).click();
		await expect(announcer).toHaveText('Zoom: fit width');
	});

	test('phones leave zoom to pinching', async ({ page, isMobile }) => {
		test.skip(!isMobile, 'Desktop has the zoom control');
		await openMockup(page, '/mockups/typewriter');
		await expect(page.getByRole('group', { name: 'Zoom' })).toBeHidden();
	});
});

test('the top bar fits on one line in a narrow window', async ({ page, isMobile }) => {
	test.skip(isMobile, 'Phones hide the zoom control and element picker');
	await page.setViewportSize({ width: 820, height: 900 });
	await openMockup(page, '/mockups/typewriter');
	const parts = ['.title', '.status', '.element-picker', '.zoom', '[data-testid="theme-toggle"]'];
	const boxes = await Promise.all(parts.map((part) => page.locator(part).boundingBox()));
	for (let i = 1; i < boxes.length; i++) {
		expect(boxes[i]!.x, `${parts[i]} starts after ${parts[i - 1]} ends`).toBeGreaterThanOrEqual(
			boxes[i - 1]!.x + boxes[i - 1]!.width
		);
	}
	// The title's text doesn't spill out over the save status.
	expect(await page.locator('.title').evaluate((t) => t.scrollWidth <= t.clientWidth)).toBe(true);
	// Fit width stays one line of text.
	expect(
		(await page.getByRole('button', { name: 'Fit width' }).boundingBox())!.height
	).toBeLessThan(40);
});

// Regression checks from story 0.10's tokens: the page was shorter than US Letter, because its
// margins came out of its height, and the browser's default margin left a white edge round the app.
test('the script page is US Letter shaped', async ({ page }) => {
	await openMockup(page, '/mockups/typewriter?theme=dark');
	const sheet = (await page.locator('article.page').boundingBox())!;
	expect(sheet.height / sheet.width).toBeCloseTo(11 / 8.5, 2);
});

test('the app reaches the edges of the window', async ({ page }) => {
	await openMockup(page, '/mockups/typewriter?theme=dark');
	const app = (await page.getByTestId('mockup').boundingBox())!;
	expect(app.x).toBe(0);
	expect(app.width).toBe(page.viewportSize()!.width);
});
