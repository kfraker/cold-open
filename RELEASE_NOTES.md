# Release notes

What changed in each version, in plain language, one line per change. The [changelog](CHANGELOG.md) has the full technical detail.

## Unreleased
- Started the project: license, README, contribution guide, decision log and the first set of requirements.
- Wrote the planning documents: what the app is for, quality targets, how it's built, how it stays secure, how releases and backups work, and the main risks.
- Wrote every planned feature as stories with acceptance criteria, and listed all 36 things a person can do in the app, with the devices each must be tested on.
- Tested the riskiest idea first with a throwaway prototype: a 157-page script shows accurate pages while typing stays fast in Chrome, Firefox and Safari's engines.
- Set up the app's foundation: a placeholder home page, automatic formatting and code checks before every commit, and the first two automated tests.
- Every change pushed to GitHub is now tested automatically in Chrome, Firefox and Safari's engines and at two phone sizes, with accessibility, license and security checks.
- The code is now scanned for security bugs, dependencies are watched and updated weekly, and the live version can only change through a pull request with every check passing.
- Every change merged into the development branch gets a private preview site, and an update to the live site is held back if any test fails.
- The live site is up, showing a placeholder page.
- Automatic dependency updates now skip two major upgrades the project isn't ready for, with the reasons recorded.
- The first automatic dependency updates (small fixes to the build tools) are in.
- Set up the database, with a separate sandbox for testing. Everything except the live site shows a SANDBOX badge, and a setup pointed at the wrong database refuses to start.
- Updated the app framework to fix two security problems found in it, one of which could have exposed server secrets to the browser.
- Every change is now checked for speed: the home page must load quickly on a simulated mid-range phone, and typing in a 150-page script must stay fast, or the change can't go in.
- Fixed a security problem in a testing tool. Two others, in build tools that never reach the live site, are allowed for 10 days until their fixes are proven safe, after which the security check fails again unless they're fixed.
- Made three design mockups (film studio, classic typewriter, and quiet and minimal), each in light and dark, to choose the app's look from. Only the test site shows them.
- Typewriter will be the app's default look, with six others to choose from: Studio, Minimalist, Library, Midnight, Noir and Golden hour. All seven are on the test site's mockup pages, in light and dark.
- Every look now shares one layout, so the buttons and panels never move. Only the colours change.
- The script page can be zoomed from 50% to 200%, or set to fill the space with Fit width (up to 200%).
- Zooming in and then narrowing the window to phone size no longer leaves the page stuck zoomed in.
- Switching looks never moves anything on the screen, at any window width.
- Screen readers announce the zoom level only when you change it.
- On phones, the list of looks fades at the edge to show you can swipe for more.
- The seven looks are now the app's shared colour settings: every page uses the Typewriter look and follows the device's light or dark setting.
- Added the app's basic building blocks (buttons, icon buttons and toggles), and rebuilt the mockup from them. They work in every look and theme.
- A test now stops any colour being written into a page outside the seven looks, and another checks every look's colours stay readable.
- The script page in the mockup is now the true shape of a US Letter sheet. It was too short before.
- The mockup no longer has a thin white edge around it.
- The "page not found" page now has a proper title, so screen readers and browser tabs can name it.
- A new Settings menu in the top bar lets you choose any of the seven looks, and a light, dark or automatic theme. Changes apply straight away.
- Your look, theme and side panels are remembered on your device, and every page opens in them with no flash of the default look.
- The app's frame (top bar, side panels and phone drawers) is now one shared piece, ready for the editor and project list.
- The SANDBOX banner's colours are now checked for readability like the rest of the app.
- Screenshots of the app in light and dark, on a desktop and two phone sizes, are now compared on every change to catch unintended visual changes.
- Planned how you'll choose a look: first in Settings, then on a welcome screen the first time you sign in, saved to your account.
- The Settings menu now fits on the narrowest phones instead of running off the left edge.
- Previewing looks in Settings no longer fills the browser's history, so one Back leaves the page.
- Changed the plan so you can write with a partner: at the same time with live cursors and comments, or apart, with offline work merged. It comes straight after the first real release.
- Planned Fountain import for the first real release, so existing scripts can come in.
- Planned bold, italic and underline, find and replace, automatic (CONT'D), working spell check, a one-click download of all your scripts, and safer Fountain import that never prints your private notes.
- Planned that an expired sign-in never loses what you've written.
