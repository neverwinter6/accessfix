// Builds the fine-tuning files from real violations captured with the scanner.
// The prompt is produced by the same fixRequest() the agent uses at runtime.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fixRequest, type Edit } from "../agent/src/fixer/fix.js";
import { planEdits } from "../agent/src/plan.js";
import type { Violation } from "../agent/src/types.js";

// Run from the repository root: npm run data
const root = process.cwd();
const dataDir = join(root, "training", "data");
const cases = JSON.parse(readFileSync(join(dataDir, "cases.json"), "utf8")) as {
  name: string;
  repo: string;
  pageText: string;
  violations: Violation[];
}[];
const gold = JSON.parse(readFileSync(join(dataDir, "gold.json"), "utf8")) as Record<string, Edit>;

// The demo shop is the training site. The plain HTML library is held out for evaluation.
const splitOf = (page: string) => (page.startsWith("demo") ? "train" : "eval");
const records: Record<"train" | "eval", unknown[]> = { train: [], eval: [] };
const textRecords: Record<"train" | "eval", unknown[]> = { train: [], eval: [] };
const keys = new Set<string>();

for (const page of cases) {
  const split = splitOf(page.name);
  const { edits } = planEdits(page.violations);
  for (const group of edits) {
    const [first] = group;
    const { file, line } = first.source!;
    const key = `${page.name}|${first.rule}|${file}|${line}`;
    keys.add(key);
    const expected = gold[key];
    if (!expected) throw new Error(`Missing gold edit for ${key}`);

    const source = readFileSync(resolve(root, page.repo, file), "utf8");
    const image = first.screenshot ? resolve(dataDir, first.screenshot) : undefined;
    const request = fixRequest(group, file, source, Boolean(image), page.pageText);
    const content = image
      ? [{ type: "image", image }, { type: "text", text: request.prompt }]
      : [{ type: "text", text: request.prompt }];

    records[split].push({
      id: key,
      task: image ? "vision" : "fix",
      messages: [
        { role: "system", content: [{ type: "text", text: request.system }] },
        { role: "user", content },
        { role: "assistant", content: [{ type: "text", text: JSON.stringify(expected) }] },
      ],
      expected,
    });

    // Packed-GGUF training is text-only. The vision examples still use the same runtime prompt,
    // and the adapter is applied to the base model that keeps its vision projector in Ollama.
    if (!image) {
      textRecords[split].push({
        id: key,
        task: "fix",
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.prompt },
          { role: "assistant", content: JSON.stringify(expected) },
        ],
        expected,
      });
    }
  }
}

const missing = Object.keys(gold).filter((key) => !keys.has(key));
if (missing.length) throw new Error(`Gold edits with no matching violation: ${missing.join(", ")}`);

for (const split of ["train", "eval"] as const) {
  for (const [suffix, set] of [["", records], ["_text", textRecords]] as const) {
    const path = join(dataDir, `${split}${suffix}.jsonl`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${set[split].map((record) => JSON.stringify(record)).join("\n")}\n`);
    console.log(`${split}${suffix}: ${set[split].length} examples -> ${path}`);
  }
}
