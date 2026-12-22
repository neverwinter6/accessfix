// The same results as a single web page, with screenshots and the diff.
// No scripts: the report is plain HTML and CSS, and it passes axe itself.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { RunSummary, Violation } from "../types.js";
import { passedIds, type ReportExtras } from "./report.js";

export type PageShots = { url: string; before: Buffer; after?: Buffer };

// The report is also opened straight from out/report.html, so keep its fonts
// with it instead of guessing that the browser has the same ones installed.
const fontCss = [
  ["Inter", "normal", "inter.woff2"],
  ["EB Garamond", "normal", "eb-garamond.woff2"],
  ["EB Garamond", "italic", "eb-garamond-italic.woff2"],
]
  .map(([family, style, file]) => {
    const data = readFileSync(fileURLToPath(new URL(`../ui/${file}`, import.meta.url))).toString("base64");
    return `@font-face { font-family: "${family}"; font-style: ${style}; font-weight: 400; font-display: swap; src: url(data:font/woff2;base64,${data}) format("woff2"); }`;
  })
  .join("\n");

// Everything shown comes from the scanned site or the model: never trust it as HTML.
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const image = (png: Buffer, alt: string) => `<img src="data:image/png;base64,${png.toString("base64")}" alt="${escape(alt)}">`;

const list = (title: string, items: string[]) =>
  items.length ? `<section><h2>${title}</h2><ul>${items.map((item) => `<li>${escape(item)}</li>`).join("")}</ul></section>` : "";

const stat = (value: string, label: string) => `<div class="stat"><dt>${label}</dt><dd>${value}</dd></div>`;

const pageName = (url: string) => (URL.canParse(url) ? new URL(url).pathname : url);

// Added and removed lines get a color; the +/- sign stays, so color is not the only clue.
const colorDiff = (patch: string) =>
  patch
    .split("\n")
    .map((line) => {
      const kind = /^(\+\+\+|---)/.test(line) ? "" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "";
      return kind ? `<span class="${kind}">${escape(line)}</span>` : escape(line);
    })
    .join("\n");

// One block per changed file, closed until the reader asks for it.
const fileDiffs = (diff: string) =>
  diff
    .split(/^(?=Index: )/m)
    .filter((patch) => patch.trim())
    .map((patch) => {
      const file = /^Index: (.+)$/m.exec(patch)?.[1] ?? "Changes";
      return `<details><summary>${escape(file)}</summary><pre tabindex="0"><code>${colorDiff(patch.trim())}</code></pre></details>`;
    })
    .join("\n");

export function buildHtmlReport(summary: RunSummary, extras: ReportExtras, pages: PageShots[], diff: string): string {
  const { contrastIssues, otherIssues = {}, skipped = new Set<string>(), introduced = [], heard = new Map() } = extras;
  const passed = passedIds(summary);
  const total = summary.violations.length;
  const percent = total ? Math.round((passed.size / total) * 100) : 100;
  const explanations = new Map(summary.fixes.map((fix) => [fix.violationId, fix.explanation]));
  const { lighthouseBefore: scoreBefore, lighthouseAfter: scoreAfter } = summary;

  const card = (violation: Violation) => {
    const { before = "–", after = "–" } = heard.get(violation.id) ?? {};
    const fixed = passed.has(violation.id);
    const [kind, result] = fixed ? ["ok", "Fixed"] : skipped.has(violation.id) ? ["skip", "Skipped"] : ["todo", "Needs a human"];
    const where = violation.source ? `${violation.source.file}:${violation.source.line}` : violation.selector;
    const why = fixed ? explanations.get(violation.id) : undefined;
    return `<li class="card ${kind}">
<p class="head"><strong>${escape(violation.rule)}</strong> <span class="tag">${escape(violation.impact)}</span> <span class="result">${result}</span></p>
<p class="heard"><span><small>Screen reader before</small>${escape(before)}</span>
<span><small>After</small>${fixed ? escape(after) : "–"}</span></p>
<p class="where"><code>${escape(where)}</code></p>
${why ? `<p>${escape(why)}</p>` : ""}
</li>`;
  };

  const groups = [...new Set(summary.violations.map((violation) => violation.page))].map((page) => {
    const found = summary.violations.filter((violation) => violation.page === page);
    return `<h3>Page ${escape(pageName(page))} <small>${found.filter((v) => passed.has(v.id)).length} of ${found.length} fixed</small></h3>
<ul class="cards">
${found.map(card).join("\n")}
</ul>`;
  });

  const shot = (png: Buffer, label: string, url: string) =>
    `<figure><figcaption>${label}</figcaption><div class="frame" tabindex="0" role="group" aria-label="${escape(`${label}: ${url}`)}">${image(png, `${label}: screenshot of ${url}`)}</div></figure>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AccessFix report</title>
<style>
${fontCss}
:root { color-scheme: light; --paper: #f7f7f4; --bone: #f2f1ed; --linen: #e6e5e0; --ink: #26251e; --ash: #66655f;
  --line: #26251e1a; --ember: #b93a00; --err: #a3161a; --add: #e7ebd9; --del: #f2e2dc;
  --font: "Inter", system-ui, sans-serif; --serif: "EB Garamond", Georgia, serif; --mono: ui-monospace, Menlo, Consolas, monospace; }
:root[data-theme="dark"] { color-scheme: dark; --paper: #1b1a17; --bone: #22211d; --linen: #2d2b26; --ink: #f0ede3; --ash: #a8a59c;
  --line: #f0ede31a; --ember: #ff8a4c; --err: #ff8f8f; --add: #283226; --del: #3a2420; }
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) { color-scheme: dark; --paper: #1b1a17; --bone: #22211d; --linen: #2d2b26; --ink: #f0ede3; --ash: #a8a59c;
    --line: #f0ede31a; --ember: #ff8a4c; --err: #ff8f8f; --add: #283226; --del: #3a2420; }
}
* { box-sizing: border-box; }
body { font: 400 16px/1.6 var(--font); margin: 0 auto; max-width: 1040px; padding: 48px 24px 80px; color: var(--ink); background: var(--paper); font-feature-settings: "ss01"; }
::selection { background: #8bc4f8; }
h1, h2, h3, strong, summary { font-weight: 400; }
h1 { margin: 0 0 8px; font-size: clamp(40px, 6vw, 64px); letter-spacing: -0.03em; line-height: 1.1; }
h2 { margin: 48px 0 16px; font-size: 36px; letter-spacing: -0.02em; line-height: 1.2; }
h3 { margin: 32px 0 12px; font-size: 22px; letter-spacing: -0.005em; line-height: 1.3; }
h3 small, .head .tag, .where, small { color: var(--ash); font-family: var(--mono); font-size: 12px; line-height: 1.6; }
.url { margin: 0 0 32px; color: var(--ash); font-family: var(--serif); font-size: 19px; line-height: 1.45; overflow-wrap: anywhere; }
.stats { display: flex; flex-wrap: wrap; gap: 12px; margin: 0; }
.stat { display: flex; flex-direction: column-reverse; flex: 1 1 200px; padding: 20px; background: var(--bone); border: 1px solid var(--line); border-radius: 4px; }
.stat dt { color: var(--ash); font-family: var(--mono); font-size: 12px; line-height: 1.6; }
.stat dd { margin: 0; font-size: 36px; font-weight: 400; line-height: 1.1; }
.bar { height: 8px; margin-top: 20px; border-radius: 4px; background: var(--linen); overflow: hidden; }
.bar div { height: 100%; background: var(--ink); }
.cards { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
.card { min-width: 0; padding: 16px 20px; background: var(--bone); border: 1px solid var(--line); border-left: 4px solid var(--ember); border-radius: 4px; }
.card.ok { border-left-color: var(--ink); } .card.skip { border-left-color: var(--ash); }
.card > p { margin: 8px 0 0; }
.card > p.head { margin-top: 0; }
.card p:not(.head):not(.heard):not(.where) { font-family: var(--serif); font-size: 19px; line-height: 1.45; }
.head .result { float: right; color: var(--ember); font-weight: 400; }
.ok .head .result { color: var(--ink); } .skip .head .result { color: var(--ash); }
.heard { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; overflow-wrap: anywhere; }
.heard span { padding: 10px 12px; background: var(--paper); border: 1px solid var(--line); border-radius: 4px; }
.heard small { display: block; margin-bottom: 4px; }
.where { margin-top: 8px; overflow-wrap: anywhere; }
.where code { padding: 2px 6px; background: var(--paper); border: 1px solid var(--line); border-radius: 4px; font-family: var(--mono); font-size: 12px; }
.shots { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
figure { margin: 0; } figcaption { margin-bottom: 8px; font-size: 14px; }
.frame { max-height: 480px; overflow-y: auto; background: var(--paper); border: 1px solid var(--line); border-radius: 4px; }
.frame img { display: block; width: 100%; }
details { margin-bottom: 8px; padding: 12px 16px; background: var(--bone); border: 1px solid var(--line); border-radius: 4px; }
summary { cursor: pointer; overflow-wrap: anywhere; font-family: var(--mono); font-size: 12px; line-height: 1.6; }
pre { margin: 12px 0 0; padding: 16px; overflow-x: auto; background: var(--paper); border: 1px solid var(--line); border-radius: 4px; font-family: var(--mono); font-size: 12px; line-height: 1.6; }
.add { background: var(--add); } .del { background: var(--del); }
.warning { padding: 12px 16px; color: var(--ember); background: var(--paper); border: 1px solid var(--ember); border-radius: 4px; }
@media print {
  body { max-width: none; padding: 0; }
  .card, .stat, figure { break-inside: avoid; } h2, h3 { break-after: avoid; }
  .frame { max-height: none; overflow: visible; } .frame img { max-height: 220mm; object-fit: contain; object-position: top; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; }
}
</style>
</head>
<body>
<main>
<h1>AccessFix report</h1>
<p class="url">${escape(summary.url)}</p>
<dl class="stats">
${stat(`${passed.size} of ${total}`, "issues fixed and verified")}
${scoreBefore === undefined ? "" : stat(`${scoreBefore} → ${scoreAfter ?? "–"}`, "Lighthouse accessibility")}
${stat(String(pages.length || groups.length), "pages checked")}
</dl>
<div class="bar" aria-hidden="true"><div style="width: ${percent}%"></div></div>
${introduced.length ? `<p class="warning"><strong>The fixes introduced new problems: ${escape(introduced.join(", "))}.</strong></p>` : ""}
<section>
<h2>What a screen reader gets</h2>
${groups.join("\n")}
</section>
<section>
<h2>Screenshots</h2>
${pages
  .map(
    (page) => `<h3>Page ${escape(pageName(page.url))}</h3><div class="shots">${shot(page.before, "Before", page.url)}
${page.after ? shot(page.after, "After", page.url) : "<p>The page did not load after the fixes.</p>"}</div>`,
  )
  .join("\n")}
</section>
<section>
<h2>Code changes</h2>
${fileDiffs(diff)}
</section>
${list("Color contrast (reported, not changed)", contrastIssues)}
${list("Other issues found (not fixed by AccessFix)", Object.entries(otherIssues).map(([rule, count]) => `${rule}: ${count}`))}
</main>
</body>
</html>
`;
}
