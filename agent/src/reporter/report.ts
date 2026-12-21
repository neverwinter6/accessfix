// Readable Markdown report, also used as the pull request description.
import type { RunSummary } from "../types.js";

export type ReportExtras = {
  contrastIssues: string[];
  otherIssues?: Record<string, number>; // axe rules AccessFix does not fix
  skipped?: Set<string>; // left out on purpose with --only or --max
  introduced?: string[]; // rules that got worse after the fixes
  heard?: Map<string, { before?: string; after?: string }>; // screen reader view, by violation id
};

export const passedIds = (summary: RunSummary) =>
  new Set(summary.verifications.filter((v) => v.passed).map((v) => v.violationId));

export function buildReport(summary: RunSummary, extras: ReportExtras): string {
  const { contrastIssues, otherIssues = {}, skipped = new Set<string>(), introduced = [], heard = new Map() } = extras;
  const { violations, fixes, verifications } = summary;
  const passed = passedIds(summary);
  const cell = (text?: string) => (text ?? "–").replaceAll("|", "\\|");

  const lines = [
    "# AccessFix report",
    "",
    `**${passed.size} of ${violations.length}** accessibility issues fixed and verified on ${summary.url}`,
    "",
    ...(summary.lighthouseBefore === undefined
      ? []
      : [`Lighthouse accessibility score: ${summary.lighthouseBefore} → ${summary.lighthouseAfter ?? "n/a"}`, ""]),
    "| Issue | Rule | Impact | Where | A screen reader gets: before | after | Result |",
    "|---|---|---|---|---|---|---|",
    ...violations.map((violation) => {
      const where = violation.source ? `${violation.source.file}:${violation.source.line}` : violation.selector;
      const result = passed.has(violation.id) ? "✅ fixed" : skipped.has(violation.id) ? "⏭️ skipped" : "❌ needs a human";
      const { before, after } = heard.get(violation.id) ?? {};
      const fixedAfter = passed.has(violation.id) ? after : undefined;
      return `| ${violation.id} | ${violation.rule} | ${violation.impact} | \`${where}\` | ${cell(before)} | ${cell(fixedAfter)} | ${result} |`;
    }),
    "",
    "## What changed",
    "",
    // One line per source edit, even when it fixed several elements.
    ...new Set(
      fixes.filter((fix) => passed.has(fix.violationId)).map((fix) => `- \`${fix.file}\`: ${fix.explanation}`),
    ),
  ];

  if (verifications.some((v) => v.layoutChanged)) {
    lines.push("", "⚠️ The page looks different after the fixes. Please check it before merging.");
  }
  if (introduced.length) {
    lines.push("", `⚠️ The fixes introduced new accessibility problems: ${introduced.join(", ")}. Do not merge as is.`);
  }
  if (contrastIssues.length) {
    lines.push("", "## Color contrast (reported, not changed)", "", ...contrastIssues.map((s) => `- \`${s}\``));
  }
  if (Object.keys(otherIssues).length) {
    lines.push("", "## Other issues found (not fixed by AccessFix)", "");
    lines.push(...Object.entries(otherIssues).map(([rule, count]) => `- \`${rule}\`: ${count}`));
  }
  return lines.join("\n") + "\n";
}
