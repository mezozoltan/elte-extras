# <picture><source media="(prefers-color-scheme: dark)" srcset="docs/title-dark.svg"><img src="docs/title-light.svg" alt="ELTE Extras" width="230" height="40"></picture>

A Firefox extension for [ELTE's Structogram editor](https://progalap.elte.hu/stuki/), [ELTE's Specification editor](https://progalap.elte.hu/specifikacio/), and [ELTE's Progenv](https://progenv.inf.elte.hu/hu): Adding whats already supposed to be there.

![History panel](docs/preview.png)

You can disable the changes made to the sites separately in the extension’s toolbar icon. Reload an affected page after changing its checkbox, as the extension doesn't auto reload them.

## Features

- History toggle in the header.
- Search saved structograms by name, UUID, or date.
- Reuses the editor's login session. Passwords are never requested by the extension.
- First-save naming dialog for new documents.
- Progenv sidebar dropdowns show each course and group, with direct topic links, task counts, scores, and deadlines.
- Hints on failed Progenv tests when output differs only in characters invisible by just looking.
- Draggable divider between the specification editor's Specification and Data columns.
- A red **Log in** button or **Logged in** status on [Klettner course pages](https://klettner.web.elte.hu/?p=722) that link to the protected login file.

## Install in Firefox

Requires Firefox 128 or later.

1. Download the signed **ELTE Extras `.xpi`** file from [Releases](https://github.com/mezozoltan/elte-extras/releases).
2. Open `about:addons` in Firefox and select **Extensions**.
3. Click the gear icon and choose **Install Add-on From File…**.
4. Select the downloaded `.xpi` file and confirm the installation and requested permissions.
5. Reload any open Stuki, Specifikáció, or Progenv tabs.

Open the toolbar's extensions menu to access or pin **ELTE Extras**. Its popup lets you enable or disable changes separately for each site.

To update manually, download the newer signed `.xpi` and repeat the installation steps.

Signed versions containing the GitHub update URL can receive future Firefox updates automatically.

[Firefox installation help](https://support.mozilla.org/en-US/kb/find-and-install-add-ons-add-features-to-firefox)

## Install in Chromium, Chrome, Brave, or Edge

Requires Chrome 148 or later to work.

1. Download the extension **ZIP** and extract it into a folder you will keep on your computer.
2. Open your browser's extensions page:
   - Chromium or Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
   - Edge: `edge://extensions`
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
5. Reload any open Stuki, Specifikáció, or Progenv tabs.

Keep the extracted folder in place, the browser loads the extension from it. Open the toolbar's extensions menu to access or pin **ELTE Extras**.

To update, replace the files in that folder with the newer version, click **Reload** on the extension's card in the extensions page.

[Chrome's unpacked-extension installation guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

## Progenv course dropdowns

![Progenv sidebar example with synthetic data](docs/progenv-preview.png)

The extension reads your course list using your current Progenv session, follows each course to its group page or group list, and shows compact topic links in a separate section below the three original navigation items (Kurzusok, Feladattár, Rólunk). For example, **Programozás · X. csoport** expands to show that group's topics plus course-level topics.

Individual task links appear only beneath topics with a deadline or closing date, regardless of completion percentage. Topics with upcoming deadlines appear first, earliest deadline first.

Hover over a sidebar topic to turn its percentage badge into an **×** button. Confirm to hide that topic and its task links. Hidden topics have a **Show in sidebar** button on their course/group card and topic page. These choices are saved locally and also apply after switching languages.

Drag topics to reorder them within their course/group. With a topic focused, **Alt+↑ / Alt+↓** also moves it. Right-click a topic (or press **Shift+F10**) to show or hide its task links, including topics without a deadline. Topic order and task visibility are saved across reloads and language changes; topics without a custom order keep the deadline-based order.

## Progenv output-difference hints

![Output hint example using synthetic test data](docs/output-hint-preview.png)

In **Beadások → Tests**, expand a failed test to compare the expected and submitted outputs. If the visible values match but the strings differ in whitespace or supported invisible characters, a small note explains the difference. Examples include an extra or missing final newline, trailing spaces, a tab instead of a space, LF versus CRLF line endings, a non-breaking space, a BOM, or a zero-width space. Hover over the note for the first differing line/character and the trailing-whitespace details.

This feature reads only test results already rendered in the page. It makes no network requests, performs no submissions or re-runs, and stores no test/output data. Hints update as test details load or submissions change.

## API and privacy

Stuki and Specifikáció keep read-only copies of saved documents in the browser. **Helyi mentések** opens the available copies. Saved UUID links check ELTE first and can open a local copy during an outage. While that copy is open, the extension checks whether ELTE can serve the document again and reloads when it can. Open the editors while signed in to let the extension collect copies. It can cache documents the server returns in its list, plus documents you open or save. The editor site and its assets must still load.

The extension runs on the Structogram and Specification editors, Progenv, and supported Klettner course pages. Stuki history reads:

- `GET https://webprogramozas.inf.elte.hu:3000/me` using the existing session.
- `GET https://webprogramozas.inf.elte.hu:3001/structograms` using the returned access token.

Progenv reads the signed-in `/{locale}/courses` page and the course/group URLs linked from it. It uses the browser’s existing same-origin cookies without reading or persisting them.

On supported pages at `https://klettner.web.elte.hu`, the extension checks the site's small `/Downloads/progptin/login.txt` file using the existing browser session. It retries once if the result is inconclusive, then leaves the navigation control hidden. The **BEJELENTKEZÉS** button opens ELTE's official form in a dialog. To open it in a new tab, Ctrl-click or Cmd-click **BEJELENTKEZÉS**. The extension never reads credentials. If updating Firefox and the new control is missing, allow ELTE Extras on `klettner.web.elte.hu` in Firefox's extensions menu and reload the page.

Open a protected slide deck to use the slide viewer. Use the left and right arrows to move between slides, or type a page number to jump to it. The viewer preloads nearby slides.

There is no telemetry, deletion, or account-management functionality. When you explicitly confirm a first save, the extension renames the first function through the editor’s own controls and invokes its existing Save action. The editor then performs its normal authenticated `POST /structograms`; the extension does not construct a separate save request. The list endpoint already exists, the extension just adds a button for it.

This is an independent extension, not an official ELTE add-on. The original site's bundled code and CSS are not included in this repository.

## Development tests

Use Node.js 24, Python 3, and Firefox. Run `npm ci`, `npx playwright install chromium`, then `npm test` for the complete suite. The Firefox check installs the extension into a temporary browser profile and checks its real settings API. Selenium downloads geckodriver if needed.

The Stuki integration test downloads the public editor bundle into a temporary folder; set `STUKI_BUNDLE_PATH` to reuse a local copy. All editor API requests in that test are intercepted with synthetic data.
