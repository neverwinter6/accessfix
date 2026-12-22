// The same results as a single web page, with screenshots and the diff.
// No scripts: the report is plain HTML and CSS, and it passes axe itself.
import type { RunSummary, Violation } from "../types.js";
import { passedIds, type ReportExtras } from "./report.js";

export type PageShots = { url: string; before: Buffer; after?: Buffer };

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
:root { color-scheme: light dark; --bg: #f6f7f9; --card: #fff; --text: #16181d; --soft: #4a5160; --line: #d8dce3;
  --ok: #0f6b39; --todo: #94400a; --add: #e2f5e9; --del: #fde6e6; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #101216; --card: #191c22; --text: #eceef2; --soft: #b4bbc8; --line: #333945;
    --ok: #6fd39b; --todo: #ffb37a; --add: #143524; --del: #451d20; }
}
body { font: 16px/1.5 system-ui, sans-serif; margin: 0 auto; max-width: 1040px; padding: 32px 20px; color: var(--text); background: var(--bg); }
h1 { margin: 0; font-size: 32px; } h2 { margin: 40px 0 12px; } h3 small, .head .tag, .where, small { color: var(--soft); font-weight: 400; }
.url { color: var(--soft); margin: 0 0 24px; overflow-wrap: anywhere; }
.stats { display: flex; flex-wrap: wrap; gap: 12px; margin: 0; }
.stat { display: flex; flex-direction: column-reverse; flex: 1 1 200px; background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 16px 20px; }
.stat dt { color: var(--soft); } .stat dd { margin: 0; font-size: 36px; font-weight: 700; }
.bar { height: 10px; margin-top: 12px; border-radius: 5px; background: var(--line); overflow: hidden; }
.bar div { height: 100%; background: var(--ok); }
.cards { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
.card { background: var(--card); border: 1px solid var(--line); border-left: 5px solid var(--todo); border-radius: 10px; padding: 4px 16px; min-width: 0; }
.card.ok { border-left-color: var(--ok); } .card.skip { border-left-color: var(--line); }
.head .result { float: right; font-weight: 700; color: var(--todo); } .ok .head .result { color: var(--ok); } .skip .head .result { color: var(--soft); }
.heard { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; overflow-wrap: anywhere; }
.heard span { border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; } .heard small { display: block; }
.where { overflow-wrap: anywhere; font-size: 14px; }
.shots { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
figure { margin: 0; } figcaption { font-weight: 700; margin-bottom: 4px; }
.frame { max-height: 480px; overflow-y: auto; border: 1px solid var(--line); border-radius: 10px; }
.frame img { display: block; width: 100%; }
details { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 10px 16px; margin-bottom: 8px; }
summary { cursor: pointer; font-weight: 700; overflow-wrap: anywhere; }
pre { overflow-x: auto; font-size: 13px; } .add { background: var(--add); } .del { background: var(--del); }
.warning { border: 2px solid var(--todo); border-radius: 10px; padding: 12px 16px; color: var(--todo); }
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
