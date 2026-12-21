// CLI: accessfix --url <url> --repo <path> [--pr] [--keep] [--no-lighthouse]
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { askModel } from "./fixer/model.js";
import { run } from "./pipeline.js";

const envFile = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { values } = parseArgs({
  options: {
    url: { type: "string" },
    repo: { type: "string" },
    pr: { type: "boolean", default: false },
    keep: { type: "boolean", default: false },
    "no-lighthouse": { type: "boolean", default: false },
  },
});
if (!values.url || !values.repo) {
  console.error("Usage: npm run fix -- --url <url> --repo <path> [--pr] [--keep] [--no-lighthouse]");
  process.exit(1);
}

// npm runs workspace scripts inside agent/: resolve paths from where the user typed the command.
const cwd = process.env.INIT_CWD ?? process.cwd();
const outDir = resolve(cwd, "out");

const { report, prUrl } = await run({
  url: values.url,
  repo: resolve(cwd, values.repo),
  outDir,
  ask: askModel,
  keep: values.keep,
  pr: values.pr,
  lighthouse: !values["no-lighthouse"],
  log: console.log,
});

console.log(`\n${report}\nSaved in ${outDir}`);
if (prUrl) console.log(`Pull request: ${prUrl}`);
