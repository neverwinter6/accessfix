// Reports accessibility problems without changing anything or calling the model. Used by CI.
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { announcementKey } from "./scanner/announce.js";
import { scan } from "./scanner/scan.js";

export type Counts = Record<string, number>;

/** Rules with more problems than in the baseline; without one, any problem counts. */
export function worse(counts: Counts, baseline: Counts = {}): string[] {
  return Object.keys(counts).filter((rule) => counts[rule] > (baseline[rule] ?? 0));
}

export async function check(pages: string[], outDir: string, baselineFile?: string) {
  const counts: Counts = {};
  const rows: string[] = [];
  for (const url of pages) {
    const { violations, heard } = await scan(url);
    for (const violation of violations) {
      counts[violation.rule] = (counts[violation.rule] ?? 0) + 1;
      const said = heard[announcementKey(violation.rule, violation.selector)].replaceAll("|", "\\|");
      rows.push(`| ${violation.rule} | ${new URL(url).pathname} | \`${violation.selector}\` | ${said} |`);
    }
  }

  const baseline: Counts | undefined = baselineFile ? JSON.parse(await readFile(baselineFile, "utf8")) : undefined;
  const failed = worse(counts, baseline);
  const verdict = failed.length
    ? `❌ ${baseline ? "New accessibility problems" : "Accessibility problems"}: ${failed.join(", ")}`
    : `✅ No ${baseline ? "new " : ""}accessibility problems`;

  const report = [
    "## AccessFix check",
    "",
    verdict,
    "",
    `${rows.length} problems on ${pages.length} page(s)`,
    "",
    "| Rule | Page | Element | A screen reader gets |",
    "|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");

  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, "check.json"), JSON.stringify(counts, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
  return { report, failed: failed.length > 0 };
}
