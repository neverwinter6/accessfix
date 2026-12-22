# AccessFix Chrome (experimental)

> An optional companion to the AccessFix agent, for trying fixes from the browser. It verifies
> the open page only. For whole sites, Lighthouse, screenshot comparison and pull requests, use the agent
> (see the [main README](../README.md)).

AccessFix is a Manifest V3 Chrome extension for auditing the currently open development page, locating likely source files inside a user-selected project folder, asking Anthropic for conservative accessibility edits, and requiring a human diff review before any source write.

## Install

1. Open `chrome://extensions` and enable **Developer mode**.
2. Select **Load unpacked** and choose this `extension/` folder.
3. Open your local development site in Chrome over HTTP(S), then open the extension.
4. Choose the project folder that contains that page's source. Chrome asks for directory access; the handle is kept locally in extension IndexedDB so the chooser need not be repeated. Revoke access/remove the extension to withdraw that grant.
5. Enter your own Anthropic API key in the popup, select **Load models**, then select an available Claude model. Model IDs are fetched live from the Anthropic Models API; the newest Sonnet is preselected when available. Re-enter the key when reopening the popup.
6. Scan the page. To request code proposals, select **Generate source fix proposals**. Inspect every proposed complete-file before/after diff, then explicitly choose **Apply and verify**. Nothing is written before that action.
7. After writing, the extension reloads the page, scans it again and shows which findings are fixed and which are still there. It warns when the page broke or a new problem appeared. **Undo edits** restores the original files; it works until you close the popup.
8. The report, diff, and best-effort screenshot are saved in `<selected-project>/.accessfix/`. **Rescan and save local report** repeats the check.

## Local-only and secret handling

- The extension has no local HTTP service, backend, telemetry, analytics, GitHub API, Git, commit, push, or pull-request functionality.
- The only credential is the Anthropic API key you enter. The key stays in the open popup's JavaScript memory and is sent directly to `https://api.anthropic.com` in the API request header. It is not written to extension storage, the project, logs, the report, or this repository. Closing/reopening the popup clears it; enter it again when needed. Never paste your key into issue reports or source files.
- Before you request proposals, scans and source matching run locally in Chrome. On proposal request, only the findings and up to 12 ranked candidate source files (complete files, each at most 75,000 characters, 105,000 characters total) are sent to Anthropic using your key and selected model. The entire selected project is not uploaded. Local indexing stops after 500 source files or 12 million characters; an individual source file must be at most 75,000 characters and fit the 105,000-character request budget to be sent. Excluded folders include `.git`, `node_modules`, `dist`, `build`, `.next`, and `vendor`. The API provider's own data handling applies to those requests.
- The project directory is chosen through Chrome's directory picker. Reads and writes are performed by the browser's File System Access API and are confined to that granted directory; generated paths are checked against traversal. The extension checks that original file contents still match the proposal before writing. Review and back up important files as usual.
- `manifest.json` requests only `activeTab`, `scripting`, and `https://api.anthropic.com/*`. axe-core 4.14.1 and its MPL-2.0 license are vendored; page scans do not download a scanner script.

## Audit and source matching

The extension bundles axe-core 4.14.1 and runs its WCAG 2 A/AA, WCAG 2.1 A/AA, WCAG 2.2 AA, and best-practice tagged rules on the active HTTP(S) tab. It reports axe violations, impact, targets, and failure summaries; axe incomplete checks are noted as requiring manual review. It can highlight findings in the page.

Source candidates are ranked by `data-src`, `data-file`, `data-source`, `data-component`, `data-testid`, or `data-react-source` hints where present, then by target selectors, visible text, filename and source text. Framework build output, dynamic rendering, minified/bundled files, source maps, server templates, and indirect component ownership can make a source match uncertain. The AI is given only ranked complete candidate files. If no safe match is available, it may return no edit; narrow the selected folder or add source hints rather than accepting a guessed location.

Only these rule IDs are eligible for AI source proposals: `image-alt`, `button-name`, `label`, `select-name`, `link-name`, `html-has-lang`, and `document-title`. Other findings, including contrast, are report-only. Image descriptions and control labels need human judgment. AI-generated code is not guaranteed correct or compliant.

Lighthouse is not run. The extension's axe scan is not exhaustive and does not certify WCAG conformance; manually test keyboard interaction, screen readers, responsive states, semantics, and incomplete axe checks.

## Local artifacts

After the post-edit verification action, the extension writes:

- `.accessfix/report.md` — timestamp, page URL/title, verification result, axe scope, rule, impact, handling classification, finding and target, plus limitations.
- `.accessfix/fixes.diff` — unified diff for the reviewed file changes (or a note when none were proposed).
- `.accessfix/verification.png` — best-effort screenshot of the active tab after rescanning; if Chrome blocks capture, the other report artifacts are still saved.

All three are local to the chosen folder. The report may include the scanned page URL and accessibility finding details; treat it as project data.

## Tests

The deterministic static test and JavaScript syntax checks need no API key. The browser test exercises axe, scan and highlight:

```sh
python3 tests/static.py
node --test tests/verify.test.mjs
node --check popup.js
node --check page-agent.js
python3 -m pip install -r requirements-test.txt
python3 -m playwright install chromium
python3 tests/smoke.py
```

The browser test requires Playwright and Chromium. The extension's Anthropic requests, Chrome directory-picker permissions and real local source-file writes are not tested without a live Chrome profile/API key; no API key is needed for the included tests.
