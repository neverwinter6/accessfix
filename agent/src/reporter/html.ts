// The same results as a single web page, with screenshots and the diff.
import type { RunSummary } from "../types.js";
import { passedIds, type ReportExtras } from "./report.js";

export type PageShots = { url: string; before: Buffer; after?: Buffer };

// Everything shown comes from the scanned site or the model: never trust it as HTML.
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const image = (png: Buffer, alt: string) => `<img src="data:image/png;base64,${png.toString("base64")}" alt="${escape(alt)}">`;

const list = (title: string, items: string[]) =>
  items.length ? `<h2>${title}</h2><ul>${items.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>` : "";

export function buildHtmlReport(summary: RunSummary, extras: ReportExtras, pages: PageShots[], diff: string): string {
  const { contrastIssues, otherIssues = {}, skipped = new Set<string>(), introduced = [], heard = new Map() } = extras;
  const passed = passedIds(summary);
  const score = (value?: number) => (value === undefined ? "–" : String(value));

  const rows = summary.violations.map((violation) => {
    const { before = "–", after = "–" } = heard.get(violation.id) ?? {};
    const fixed = passed.has(violation.id);
    const result = fixed ? "Fixed" : skipped.has(violation.id) ? "Skipped" : "Needs a human";
    const where = violation.source ? `${violation.source.file}:${violation.source.line}` : violation.selector;
    return `<tr><th scope="row">${escape(violation.rule)}</th><td><code>${escape(where)}</code></td>
<td>${escape(before)}</td><td>${fixed ? escape(after) : "–"}</td><td class="${fixed ? "ok" : "todo"}">${result}</td></tr>`;
  });

  const explanations = [
    ...new Set(summary.fixes.filter((fix) => passed.has(fix.violationId)).map((fix) => `${fix.file}: ${fix.explanation}`)),
  ];

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AccessFix report</title>
<style>
body { font: 16px/1.5 system-ui, sans-serif; margin: 0 auto; max-width: 960px; padding: 24px; color: #1b1b1b; background: #fff; }
table { border-collapse: collapse; width: 100%; }
th, td { border-bottom: 1px solid #ccc; padding: 8px; text-align: left; vertical-align: top; }
.scores { display: flex; gap: 32px; font-size: 24px; }
.ok { color: #14632a; } .todo { color: #8a3b00; }
.shots { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.shots img { width: 100%; border: 1px solid #ccc; }
pre { background: #f4f4f4; padding: 12px; overflow-x: auto; }
</style>
</head>
<body>
<main>
<h1>AccessFix report</h1>
<p>${escape(summary.url)}</p>
<div class="scores">
<p><strong>${passed.size} of ${summary.violations.length}</strong> issues fixed</p>
<p>Lighthouse: <strong>${score(summary.lighthouseBefore)} → ${score(summary.lighthouseAfter)}</strong></p>
</div>
${introduced.length ? `<p class="todo"><strong>The fixes introduced new problems: ${escape(introduced.join(", "))}.</strong></p>` : ""}
<h2>What a screen reader gets</h2>
<table>
<thead><tr><th scope="col">Rule</th><th scope="col">Where</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Result</th></tr></thead>
<tbody>
${rows.join("\n")}
</tbody>
</table>
${list("What changed", explanations)}
<h2>Screenshots</h2>
${pages
  .map(
    (page) => `<h3>${escape(page.url)}</h3><div class="shots"><figure>${image(page.before, "Page before the fixes")}<figcaption>Before</figcaption></figure>
${page.after ? `<figure>${image(page.after, "Page after the fixes")}<figcaption>After</figcaption></figure>` : "<p>The page did not load after the fixes.</p>"}</div>`,
  )
  .join("\n")}
<h2>Code changes</h2>
<pre tabindex="0"><code>${escape(diff)}</code></pre>
${list("Color contrast (reported, not changed)", contrastIssues)}
${list("Other issues found (not fixed by AccessFix)", Object.entries(otherIssues).map(([rule, count]) => `${rule}: ${count}`))}
</main>
</body>
</html>
`;
}
