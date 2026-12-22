# Devpost description

## Inspiration
Many websites are hard or impossible to use with a screen reader: a button is announced only as
"button", a picture as "image". According to the
[WebAIM Million 2026](https://webaim.org/projects/million/), 95.9% of the top one million home pages
have detectable WCAG failures. Most tools list these problems and leave the work to developers.
We wanted to close that gap.

## What it does
AccessFix is an AI agent that finds accessibility issues on a running website, fixes them in the
source code, verifies every fix and opens a GitHub pull request for a person to review.

- Fixes seven types of issue: missing image descriptions, unnamed buttons, links, form fields and
  dropdowns, and missing page language and title
- Shows what a screen reader gets from each element, before and after
- Runs from a local web page or from the command line: searching uses no AI, and the page shows how many
  model calls the fixes need before you start
- Crawls a whole site and fixes all its pages in one run
- Produces a visual report with scores, screenshots and code changes
- Fails a pull request that introduces new accessibility problems

Color contrast and other findings are reported, not changed.

## How we built it
TypeScript and Node. Playwright, axe-core and Lighthouse scan the site; a small Vite plugin maps each
element to its source line; a fine-tuned Qwen3.5-9B model running locally with Ollama writes the fix,
looking at a screenshot for images. Finding and verifying problems uses no AI, so the check never
relies on the model's own opinion. An Anthropic API key can be selected instead.
The web page runs on the developer's computer, next to the source code, and starts the same agent as the
command line. We test the page and the report with axe too.
We developed the project with Claude Code.

## Challenges
Mapping what the browser shows back to the code; telling identical elements apart; not mistaking a
broken page for a fixed one; restoring the source files even when a run is interrupted.

## Accomplishments
On our three-page demo shop, with the fine-tuned local model, AccessFix fixed and verified 37 of 37
issues with 14 code edits, without a cloud API key, and raised the Lighthouse accessibility score from
60 to 96. On a second, plain HTML site it fixed 9 of 9 and went from 66 to 100.

## What we learned
An automatic fix is only useful if it is verified, and passing a check is not the same as being
helpful: our first page title was just "Home" until we gave the model the page content.

## What's next
More issue types, support for more frameworks, a Shopify app for store owners, and turning our
experimental Chrome extension, which already verifies its fixes on the open page, into a full companion.

## Business model
Free and open source for individual developers; a paid hosted service that checks every pull request
for teams and agencies; later, a Shopify app for store owners.
