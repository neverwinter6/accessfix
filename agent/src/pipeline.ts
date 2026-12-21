// Connects scanner → locator → fixer → verifier → reporter.
import { writeFileSync } from "node:fs";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createPatch } from "diff";
import { coveredByImageFix } from "./fixer/covered.js";
import { fixViolations } from "./fixer/fix.js";
import type { AskModel } from "./fixer/model.js";
import { locate, resolveInRepo } from "./locator/locate.js";
import { buildHtmlReport } from "./reporter/html.js";
import { openPullRequest, type ChangedFile } from "./reporter/pr.js";
import { buildReport } from "./reporter/report.js";
import { announcementKey } from "./scanner/announce.js";
import { lighthouseScore } from "./scanner/lighthouse.js";
import { RULES, scan, type Scan } from "./scanner/scan.js";
import type { Fix, Rule, RunSummary, Violation } from "./types.js";
import { newIssues, verify } from "./verifier/verify.js";

export type Options = {
  url: string;
  pages?: string[]; // every page to check, just the url by default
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
  const pages = options.pages ?? [url];
  const befores: Scan[] = [];
  const summary: RunSummary = { url, violations: [], fixes: [], verifications: [] };
  for (const [index, page] of pages.entries()) {
    const result = await scan(page, { shotsDir: join(outDir, "shots", `page-${index + 1}`) });
    befores.push(result);
    for (const violation of result.violations) {
      violation.id = `v-${String(summary.violations.length + 1).padStart(3, "0")}`;
      summary.violations.push(violation);
    }
  }
  const textOf = (violation: Violation) => befores[pages.indexOf(violation.page)].pageText;
  if (options.lighthouse) summary.lighthouseBefore = await lighthouseScore(url);
  log(`Found ${summary.violations.length} violations on ${pages.length} page(s)`);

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

  // A link or button that only needs its image described is fixed by the image-alt edit.
  const covered = !options.only || options.only.includes("image-alt") ? coveredByImageFix(summary.violations) : new Map();
  for (const [key, group] of groups) {
    if (group.every((v) => covered.has(v.id))) groups.delete(key);
  }

  // Images first, so their alt text is already in place for the other edits.
  const selected = [...groups.values()]
    .sort((a, b) => Number(b[0].rule === "image-alt") - Number(a[0].rule === "image-alt"))
    .filter((group) => !options.only || options.only.includes(group[0].rule))
    .slice(0, options.max);

  const originals = new Map<string, string>();
  const changed: ChangedFile[] = [];
  let report = "";
  let lastError: Error | undefined;
  let introduced: string[] = [];

  // Ctrl+C skips "finally", so the files must be restored from a signal handler too.
  const onInterrupt = () => {
    for (const [file, original] of originals) writeFileSync(resolveInRepo(repo, file), original);
    log("Interrupted: source files restored");
    process.exit(130);
  };
  const signals = options.keep ? [] : (["SIGINT", "SIGTERM", "SIGHUP"] as const);
  for (const signal of signals) process.on(signal, onInterrupt);

  try {
    for (const group of selected) {
      const { file, line } = group[0].source!;
      log(`Fixing ${group[0].rule} at ${file}:${line}`);
      if (!originals.has(file)) originals.set(file, await readFile(resolveInRepo(repo, file), "utf8"));
      try {
        const fixes = await fixViolations(group, repo, ask, textOf(group[0]));
        summary.fixes.push(...fixes);
        // The same edit also counts for the links and buttons around these images.
        for (const [id, imageId] of covered) {
          const fix = fixes.find((f) => f.violationId === imageId);
          if (fix) summary.fixes.push({ ...fix, violationId: id });
        }
      } catch (error) {
        lastError = error as Error;
        log(`  could not fix it: ${lastError.message}`);
      }
    }

    // Nothing worked (typically missing credentials): stop with the reason.
    if (lastError && summary.fixes.length === 0) throw lastError;

    log("Verifying…");
    await new Promise((resolve) => setTimeout(resolve, RELOAD_DELAY_MS));
    const check = async () => {
      const results: (Scan | Error)[] = [];
      const fixedIds = new Set(summary.fixes.map((fix: Fix) => fix.violationId));
      summary.verifications = [];
      for (const [index, page] of pages.entries()) {
        const onPage = summary.violations.filter((v) => v.page === page);
        const result: Scan | Error = await scan(page, { listen: onPage }).catch((error: Error) => error);
        results.push(result);
        summary.verifications.push(...verify(befores[index], result, onPage.filter((v) => fixedIds.has(v.id))));
      }
      return results;
    };
    let afters = await check();

    // One more attempt for what is still there. Not after a broken page: there is nothing to build on.
    const failed = new Set(summary.verifications.filter((v) => !v.passed && !v.notes).map((v) => v.violationId));
    const retries = selected.filter((group) => group.some((v) => failed.has(v.id)));
    for (const group of retries) {
      log(`Retrying ${group[0].rule} at ${group[0].source!.file}:${group[0].source!.line}`);
      try {
        const fixes = await fixViolations(group, repo, ask, textOf(group[0]), true);
        const ids = new Set(fixes.map((fix) => fix.violationId));
        summary.fixes = [...summary.fixes.filter((fix) => !ids.has(fix.violationId)), ...fixes];
      } catch (error) {
        log(`  could not fix it: ${(error as Error).message}`);
      }
    }
    if (retries.length) {
      await new Promise((resolve) => setTimeout(resolve, RELOAD_DELAY_MS));
      afters = await check();
    }
    introduced = [...new Set(afters.flatMap((after, index) => newIssues(befores[index], after)))];
    if (options.lighthouse && !(afters[0] instanceof Error)) summary.lighthouseAfter = await lighthouseScore(url);

    for (const [file, original] of originals) {
      const fixed = await readFile(resolveInRepo(repo, file), "utf8");
      if (fixed !== original) changed.push({ path: file, before: original, after: fixed });
    }

    const attempted = new Set(selected.flat().map((v) => v.id));
    const fixedNow = new Set(summary.fixes.map((fix) => fix.violationId));
    const skipped = summary.violations.filter((v) => !attempted.has(v.id) && !fixedNow.has(v.id) && v.source);
    const otherIssues: Record<string, number> = {};
    for (const [rule, count] of befores.flatMap((before) => Object.entries(before.issueCounts))) {
      if (rule === "color-contrast" || RULES.includes(rule as Rule)) continue;
      otherIssues[rule] = (otherIssues[rule] ?? 0) + count;
    }
    const heard = new Map(
      summary.violations.map((violation) => {
        const index = pages.indexOf(violation.page);
        const key = announcementKey(violation.rule, violation.selector);
        const after = afters[index];
        return [violation.id, { before: befores[index].heard[key], after: after instanceof Error ? undefined : after.heard[key] }];
      }),
    );
    const extras = {
      contrastIssues: [...new Set(befores.flatMap((before) => before.contrastIssues))],
      otherIssues,
      skipped: new Set(skipped.map((v) => v.id)),
      introduced,
      heard,
    };
    report = buildReport(summary, extras);
    const diffs = changed.map((c) => createPatch(c.path, c.before, c.after)).join("\n");
    const screenshots = pages.map((page, index) => {
      const after = afters[index];
      return { url: page, before: befores[index].screenshot, after: after instanceof Error ? undefined : after.screenshot };
    });
    await mkdir(outDir, { recursive: true });
    await writeFile(join(outDir, "report.md"), report);
    await writeFile(join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
    await writeFile(join(outDir, "changes.diff"), diffs);
    await writeFile(join(outDir, "report.html"), buildHtmlReport(summary, extras, screenshots, diffs));
  } finally {
    if (!options.keep) {
      for (const [file, original] of originals) await writeFile(resolveInRepo(repo, file), original);
    }
    for (const signal of signals) process.off(signal, onInterrupt);
  }

  let prUrl: string | undefined;
  if (options.pr) {
    const passed = summary.verifications.filter((v) => v.passed).length;
    // A pull request is opened only when every fix passed and none introduced a new problem.
    if (passed > 0 && passed === summary.verifications.length && introduced.length === 0) {
      log("Opening the pull request…");
      prUrl = await openPullRequest(repo, changed, report);
    } else {
      log("No pull request: the fixes did not pass verification (see report.md)");
    }
  }

  return { summary, report, changed, prUrl };
}
