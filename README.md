# AccessFix

> AI agent that finds web accessibility issues, fixes them directly in the code, verifies every fix, and opens a pull request.

**ForgeHacks December 2026**

## The problem
Most of the web is hard or impossible to use for many people. At least
[2.2 billion people](https://www.who.int/news-room/fact-sheets/detail/blindness-and-visual-impairment)
have a near or distance vision impairment (World Health Organization, February 2026), and those who
rely on a screen reader hear only "button" or "link" when a page does not name its controls.

The [WebAIM Million 2026](https://webaim.org/projects/million/) study of the top one million home pages found:

- **95.9%** had detectable WCAG failures, with 56.1 errors per page on average
- **96%** of all errors fall into six categories, listed below with the share of pages affected

| Common error | Home pages | AccessFix |
|---|---|---|
| Low contrast text | 83.9% | reports it |
| Missing alternative text for images | 53.1% | fixes it |
| Missing form input labels | 51% | fixes it |
| Empty links | 46.3% | fixes it |
| Empty buttons | 30.6% | fixes it |
| Missing document language | 13.5% | fixes it |

Existing checkers find these problems and leave the work to developers. AccessFix writes the fix in the
source code, verifies it and opens a pull request for a person to review.

## How it works
Scanner → Locator → Fixer → Verifier → Reporter

| Step | What it does | Uses AI |
|---|---|---|
| Scanner | Playwright + axe-core list the problems; Lighthouse scores the page | no |
| Locator | Maps each problem to a file and line (`data-src` attribute, then text search) | only as last resort |
| Fixer | The fine-tuned local model edits the source; for images it looks at a screenshot to write the alt text. An Anthropic key can be selected in Account & settings to use Claude instead | yes |
| Verifier | Scans again and compares screenshots | no |
| Reporter | Markdown report and GitHub pull request | no |

Fixed rules: `image-alt`, `button-name`, `label`, `select-name`, `link-name`, `html-has-lang`, `document-title`.
Color contrast and all other axe findings are reported but not changed.
A fix that fails verification gets one more attempt.

```mermaid
flowchart LR
  URL[Running site] --> S[Scanner<br/>Playwright + axe]
  S --> L[Locator<br/>data-src, HTML, search]
  L --> F[Fixer<br/>fine-tuned local model]
  F --> V{Verifier<br/>axe + screenshots}
  V -- still failing, once --> F
  V --> R[Reporter]
  R --> O[Report + diff]
  R -- all fixes pass --> PR[GitHub pull request]
```

## Quick start
Requires Node 22.19 or newer and Ollama with the local model registered as `accessfix-qwen3.5-9b`.
The base model can be pulled with `ollama pull qwen3.5:9b`; the fine-tune and Ollama registration are
reproduced by the pipeline in [training/README.md](training/README.md). No API key is required.

```bash
npm install
npx playwright install chromium
cp .env.example .env   # optional: OLLAMA_HOST; add GITHUB_TOKEN for --pr
npm run demo           # terminal 1: demo site on http://localhost:5173
npm run fix -- --url http://localhost:5173 --repo ./demo-site   # terminal 2
```

The report, the diff and the screenshots are saved in `out/`. The source files are restored after the run
(also on Ctrl+C), and no pull request is opened if a fix fails or introduces a new problem;
add `--max 2` or `--only image-alt,label` to limit the model calls, `--keep` to keep the fixes, `--pr` to open a pull request, `--no-lighthouse` to skip the score.

Add `--crawl` to follow the links and fix every page of the site in one run (one pull request),
or `--dry-run` to see what would be fixed and where, without any model call.

Each run also writes `out/report.html`: scores, screenshots, the code changes and what a screen
reader gets from every element before and after.

### Web interface
`npm run ui` starts a web page for the agent on http://localhost:4400. Searching for problems does not call the model; before fixing them it
shows the edits and how many model calls they need. It then follows each step and shows the report.
It runs only on your computer, because it works on your source files. Pull requests are opened from the command line.
By default AccessFix uses the fine-tuned local model through Ollama; choose **Anthropic API key** in Account & settings to use Claude instead. The selection is stored in `.env` as `ACCESSFIX_PROVIDER`; without one, a saved `ANTHROPIC_API_KEY` selects Anthropic. API usage is billed by Anthropic.
The account icon in the top right opens **Account & settings**: choose open models (Ollama) or Anthropic API key, save or remove the key, see the local model status, and toggle dark mode.

### Checking pull requests
`npm run fix -- --url <url> --check` only scans and fails when there are problems; with
`--baseline <check.json>` it fails only on new ones. The
[accessibility workflow](.github/workflows/accessibility.yml) does this on every pull request.

```bash
npm test
```

A second test site in plain HTML lives in `agent/test/fixtures/static-site`:

```bash
npx vite agent/test/fixtures/static-site --port 5174
npm run fix -- --url http://localhost:5174/contact.html --repo ./agent/test/fixtures/static-site --dry-run
```

### Local model and training
The default model is `accessfix-qwen3.5-9b`, a LoRA fine-tune of Qwen3.5-9B served by Ollama. The
training data comes from real violations in the demo shop; the library site is held out for
evaluation. The dataset builder, fine-tuning script, GGUF export and evaluation commands are in
[training/README.md](training/README.md). The model keeps Qwen3.5's vision projector, so screenshots
for alt text work without a cloud call.

## Chrome extension (experimental)
[`extension/`](extension/README.md) scans the open page, asks Claude for source fixes and writes them to a local
folder after you review them. It then scans the page again to verify each fix, and can undo the edits. It covers
the open page only and does not open pull requests: the agent does.

## Results
Measured with Claude on 22 December 2026, one full run per site (Lighthouse on the home page):

| Site | Issues fixed and verified | Lighthouse accessibility | Model calls |
|---|---|---|---|
| Demo shop (React, 3 pages) | 37 of 37 | 60 → 96 | 14 (about $0.08) |
| Library site (plain HTML, 2 pages) | 9 of 9 | 66 → 100 | 8 (about $0.03) |

The demo shop keeps one color contrast problem, which is reported and not changed.

## Team
- Nicolò Giacometto — backend & agent
- Francesco Cascianelli — frontend & browser
- Alessandro Armenia — product & presentation

## License
[MIT](LICENSE). Third-party files keep their own licenses: axe-core in `extension/vendor/` (MPL-2.0), and the
demo site photos and font (see [demo-site/CREDITS.md](demo-site/CREDITS.md)).
