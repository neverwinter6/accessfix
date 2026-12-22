// Checks the fine-tuned model on the held-out library site. Run after building the Ollama model.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { applyEdit, EDIT_SCHEMA, type Edit } from "../agent/src/fixer/fix.js";
import { askModel } from "../agent/src/fixer/model.js";

const { values } = parseArgs({
  options: {
    // Evaluate the fine-tuned model by default; pass --model=qwen3.5:9b for the base.

    model: { type: "string", default: "accessfix-qwen3.5-9b" },
    data: { type: "string", default: "training/data/eval.jsonl" },
    output: { type: "string", default: "training/outputs" },
  },
});

process.env.ACCESSFIX_PROVIDER = "ollama";
process.env.ACCESSFIX_MODEL = values.model;
const records = readFileSync(values.data, "utf8")
  .split(/\r?\n/)
  .filter(Boolean)
  .map((line) => JSON.parse(line) as { id: string; task: string; messages: { content: { type: string; text?: string; image?: string }[] }[]; expected: Edit });

const normalize = (text: string) => text.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").trim();
const hasExpectedChange = (rule: string, text: string) => {
  if (rule === "image-alt") return /\balt=/.test(text);
  if (rule === "html-has-lang") return /\blang=/.test(text);
  if (rule === "document-title") return /<title>/.test(text);
  return /\baria-label=/.test(text);
};
const sourceOf = (prompt: string) => {
  const match = /<file>\n([\s\S]*)\n<\/file>/.exec(prompt);
  if (!match) throw new Error("No source file in prompt");
  return match[1];
};

const results = [];
for (const record of records) {
  const system = record.messages[0].content.map((part) => part.text ?? "").join("");
  const user = record.messages[1].content;
  const prompt = user.filter((part) => part.type === "text").map((part) => part.text ?? "").join("");
  const image = user.find((part) => part.type === "image")?.image;
  const expected = record.expected;
  const started = Date.now();
  let edit: Edit | undefined;
  let error = "";
  try {
    edit = await askModel<Edit>(image ? "vision" : "fix", {
      system,
      prompt,
      image: image ? readFileSync(image) : undefined,
      schema: EDIT_SCHEMA,
    });
  } catch (caught) {
    error = (caught as Error).message;
  }
  let applies = false;
  if (edit) {
    try {
      const after = applyEdit(sourceOf(prompt), edit, 1);
      applies = after !== sourceOf(prompt);
    } catch {
      applies = false;
    }
  }
  const rule = record.id.split("|")[1];
  const oldMatches = edit ? normalize(edit.oldText) === normalize(expected.oldText) : false;
  const newMatches = edit ? normalize(edit.newText) === normalize(expected.newText) : false;
  const hasChange = edit ? hasExpectedChange(rule, edit.newText) : false;
  results.push({
    id: record.id,
    seconds: Number(((Date.now() - started) / 1000).toFixed(1)),
    oldMatches,
    newMatches,
    hasChange,
    applies,
    error,
    got: edit,
  });
  console.log(`${edit && oldMatches && newMatches ? "PASS" : edit && hasChange && applies ? "VALID" : "FAIL"}  ${record.id}  (${results.at(-1)!.seconds}s)${error ? `  ${error}` : ""}`);
}

const count = (key: "oldMatches" | "newMatches" | "hasChange") => results.filter((result) => result[key]).length;
const summary = {
  model: values.model,
  examples: results.length,
  oldTextMatches: count("oldMatches"),
  newTextMatches: count("newMatches"),
  changesTarget: count("hasChange"),
  noErrors: results.filter((result) => !result.error).length,
  results,
};
mkdirSync(values.output, { recursive: true });
const file = join(values.output, `eval-${values.model.replace(/[^a-z0-9.-]+/gi, "-")}.json`);
writeFileSync(file, JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ ...summary, results: undefined }, null, 2));
console.log(`Saved in ${file}`);
