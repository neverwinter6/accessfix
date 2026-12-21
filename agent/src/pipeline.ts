// Connects scanner → locator → fixer → verifier → reporter.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createPatch } from "diff";
import { fixViolations } from "./fixer/fix.js";
import type { AskModel } from "./fixer/model.js";
import { locate, resolveInRepo } from "./locator/locate.js";
import { openPullRequest, type ChangedFile } from "./reporter/pr.js";
import { buildReport } from "./reporter/report.js";
import { lighthouseScore } from "./scanner/lighthouse.js";
import { scan, type Scan } from "./scanner/scan.js";
import type { Fix, RunSummary, Violation } from "./types.js";
import { verify } from "./verifier/verify.js";

export type Options = {
  url: string;
  repo: string;
  outDir: string;
  ask: AskModel;
  only?: string[]; // rules to fix, all by default
  max?: number; // maximum number of edits (one model call each), to save credits
  keep?: boolean; // leave the fixed files in the repo
  pr?: boolean;
  lighthouse?: boolean;
  log?: (message: string) => void;
};

/** Time the dev server needs to notice a changed file. */
const RELOAD_DELAY_MS = 1500;

export async function run(options: Options) {
  const { url, repo, outDir, ask, log = () => {} } = options;

  log("Scanning…");
  const before = await scan(url, join(outDir, "shots"));
  const summary: RunSummary = { url, violations: before.violations, fixes: [], verifications: [] };
  if (options.lighthouse) summary.lighthouseBefore = await lighthouseScore(url);
  log(`Found ${before.violations.length} violations`);

  log("Locating them in the source code…");
  for (const violation of summary.violations) {
    violation.source = await locate(violation, repo, ask);
  }

  // Violations from the same line of code (e.g. a .map) get a single edit.
  const groups = new Map<string, Violation[]>();
  for (const violation of summary.violations) {
    if (!violation.source) continue;
    const key = `${violation.rule} ${violation.source.file}:${violation.source.line}`;
    groups.set(key, [...(groups.get(key) ?? []), violation]);
  }

  const selected = [...groups.values()]
    .filter((group) => !options.only || options.only.includes(group[0].rule))
    .slice(0, options.max);

  const originals = new Map<string, string>();
  const changed: ChangedFile[] = [];
  let report = "";
  let lastError: Error | undefined;

  try {
    for (const group of selected) {
      const { file, line } = group[0].source!;
      log(`Fixing ${group[0].rule} at ${file}:${line}`);
      if (!originals.has(file)) originals.set(file, await readFile(resolveInRepo(repo, file), "utf8"));
      try {
        summary.fixes.push(...(await fixViolations(group, repo, ask)));
      } catch (error) {
        lastError = error as Error;
        log(`  could not fix it: ${lastError.message}`);
      }
    }

    // Nothing worked (typically missing credentials): stop with the reason.
    if (lastError && summary.fixes.length === 0) throw lastError;

    log("Verifying…");
    await new Promise((resolve) => setTimeout(resolve, RELOAD_DELAY_MS));
    const after: Scan | Error = await scan(url).catch((error: Error) => error);
    const fixedIds = new Set(summary.fixes.map((fix: Fix) => fix.violationId));
    summary.verifications = verify(before, after, summary.violations.filter((v) => fixedIds.has(v.id)));
    if (options.lighthouse && !(after instanceof Error)) summary.lighthouseAfter = await lighthouseScore(url);

    for (const [file, original] of originals) {
      const fixed = await readFile(resolveInRepo(repo, file), "utf8");
      if (fixed !== original) changed.push({ path: file, before: original, after: fixed });
    }

    const skipped = [...groups.values()].filter((group) => !selected.includes(group)).flat();
    report = buildReport(summary, before.contrastIssues, new Set(skipped.map((v) => v.id)));
    await mkdir(outDir, { recursive: true });
    await writeFile(join(outDir, "report.md"), report);
    await writeFile(join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
    await writeFile(join(outDir, "changes.diff"), changed.map((c) => createPatch(c.path, c.before, c.after)).join("\n"));
  } finally {
    if (!options.keep) {
      for (const [file, original] of originals) await writeFile(resolveInRepo(repo, file), original);
    }
  }

  let prUrl: string | undefined;
  if (options.pr) {
    const passed = summary.verifications.filter((v) => v.passed).length;
    // A pull request is opened only when every applied fix passed verification.
    if (passed > 0 && passed === summary.verifications.length) {
      log("Opening the pull request…");
      prUrl = await openPullRequest(repo, changed, report);
    } else {
      log("No pull request: some fixes did not pass verification (see report.md)");
    }
  }

  return { summary, report, changed, prUrl };
}
