// CLI: accessfix --url <url> --repo <path> [--only <rules>] [--max <n>] [--pr] [--keep] [--no-lighthouse] [--dry-run] [--crawl]
//      accessfix --url <url> --check [--baseline <check.json>] [--crawl]
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { check } from "./check.js";
import { askModel, provider, usage } from "./fixer/model.js";
import { dryRun } from "./dry-run.js";
import { run } from "./pipeline.js";
import { findPages } from "./scanner/crawl.js";
import { RULES } from "./scanner/scan.js";
import type { Rule } from "./types.js";

const envFile = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { values } = parseArgs({
  options: {
    url: { type: "string" },
    repo: { type: "string" },
    only: { type: "string" }, // e.g. image-alt,label
    max: { type: "string" },
    "dry-run": { type: "boolean", default: false }, // no model calls, no changes
    crawl: { type: "boolean", default: false }, // follow the links and check every page
    check: { type: "boolean", default: false }, // only report, fail on problems
    baseline: { type: "string" },
    pr: { type: "boolean", default: false },
    keep: { type: "boolean", default: false },
    "no-lighthouse": { type: "boolean", default: false },
  },
});
if (!values.url || (!values.repo && !values.check)) {
  console.error("Usage: npm run fix -- --url <url> --repo <path> [--only <rules>] [--max <n>] [--pr] [--keep] [--no-lighthouse] [--dry-run] [--crawl] [--check]");
  process.exit(1);
}
const max = values.max === undefined ? undefined : Number(values.max);
if (max !== undefined && !(Number.isInteger(max) && max > 0)) {
  console.error("--max must be a positive number");
  process.exit(1);
}

const only = values.only?.split(",");
const unknown = only?.filter((rule) => !RULES.includes(rule as Rule));
if (unknown?.length) {
  console.error(`Unknown rule: ${unknown.join(", ")}. Available: ${RULES.join(", ")}`);
  process.exit(1);
}

// Show problems as one readable line instead of a stack trace.
process.on("uncaughtException", (error) => {
  console.error(`\nAccessFix stopped: ${error.message}`);
  process.exit(1);
});

// npm runs workspace scripts inside agent/: resolve paths from where the user typed the command.
const cwd = process.env.INIT_CWD ?? process.cwd();
const outDir = resolve(cwd, "out");

const pages = values.crawl ? await findPages(values.url) : [values.url];

if (values.check) {
  const baseline = values.baseline && resolve(cwd, values.baseline);
  const { report, failed } = await check(pages, outDir, baseline);
  console.log(report);
  process.exit(failed ? 1 : 0);
}

const repo = resolve(cwd, values.repo!);

if (values["dry-run"]) {
  for (const page of pages) console.log(await dryRun(page, repo));
  process.exit(0);
}

const { report, prUrl } = await run({
  url: values.url,
  pages,
  repo,
  outDir,
  ask: askModel,
  only,
  max,
  keep: values.keep,
  pr: values.pr,
  lighthouse: !values["no-lighthouse"],
  log: console.log,
});

console.log(`\n${report}\nSaved in ${outDir} (open report.html in a browser)`);
console.log(
  provider() === "anthropic"
    ? `Model calls: ${usage.calls}, estimated cost: $${usage.usd.toFixed(3)}`
    : `Model calls: ${usage.calls}, local tokens: ${usage.inputTokens} in / ${usage.outputTokens} out`,
);
if (prUrl) console.log(`Pull request: ${prUrl}`);
