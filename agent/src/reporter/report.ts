// Readable Markdown report, also used as the pull request description.
import type { RunSummary } from "../types.js";

export function buildReport(summary: RunSummary, contrastIssues: string[], skipped = new Set<string>(), introduced: string[] = []): string {
  const { violations, fixes, verifications } = summary;
  const passed = new Set(verifications.filter((v) => v.passed).map((v) => v.violationId));

  const lines = [
    "# AccessFix report",
    "",
    `**${passed.size} of ${violations.length}** accessibility issues fixed and verified on ${summary.url}`,
    "",
    ...(summary.lighthouseBefore === undefined
      ? []
      : [`Lighthouse accessibility score: ${summary.lighthouseBefore} → ${summary.lighthouseAfter ?? "n/a"}`, ""]),
    "| Issue | Rule | Impact | Where | Result |",
    "|---|---|---|---|---|",
    ...violations.map((violation) => {
      const where = violation.source ? `${violation.source.file}:${violation.source.line}` : violation.selector;
      const result = passed.has(violation.id) ? "✅ fixed" : skipped.has(violation.id) ? "⏭️ skipped" : "❌ needs a human";
      return `| ${violation.id} | ${violation.rule} | ${violation.impact} | \`${where}\` | ${result} |`;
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
  return lines.join("\n") + "\n";
}
