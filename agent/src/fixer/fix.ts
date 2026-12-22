// Asks the model for an edit and applies it to the source file.
import { readFile, writeFile } from "node:fs/promises";
import { createPatch } from "diff";
import { resolveInRepo } from "../locator/locate.js";
import type { Fix, Violation } from "../types.js";
import type { AskModel, ModelRequest } from "./model.js";
import { FIX_SYSTEM } from "./prompts/fix.js";
import { loadImage } from "./vision.js";

export type Edit = { oldText: string; newText: string; explanation: string };

export const EDIT_SCHEMA = {
  type: "object",
  properties: {
    oldText: { type: "string" },
    newText: { type: "string" },
    explanation: { type: "string" },
  },
  required: ["oldText", "newText", "explanation"],
  additionalProperties: false,
};

/** The request for one edit. Shared with the training data builder so both see the same prompt. */
export function fixRequest(
  group: Violation[],
  file: string,
  before: string,
  hasImage: boolean,
  pageText = "",
  retry = false,
): ModelRequest {
  const { line } = group[0].source!;
  return {
    system: FIX_SYSTEM,
    schema: EDIT_SCHEMA,
    prompt: [
      `Violation: ${group[0].rule} (${group[0].impact})`,
      `Elements affected:\n${[...new Set(group.map((violation) => violation.html))].join("\n")}`,
      hasImage ? "The attached image is a screenshot of the first element." : "",
      pageText ? `Visible text of the page:\n<page>\n${pageText}\n</page>` : "",
      retry ? "A previous edit to this file did not solve the violation. Fix it in a different way." : "",
      `The problem is around line ${line} of ${file}:`,
      `<file>\n${before}\n</file>`,
    ].join("\n\n"),
  };
}

/** Replaces the occurrence of oldText that is closest to the given line. */
export function applyEdit(content: string, edit: Edit, nearLine: number): string {
  if (!edit.oldText) throw new Error("The edit has an empty oldText");
  if (edit.newText.includes("data-src=")) throw new Error("The edit would add a data-src attribute");

  let best = -1;
  let bestDistance = Infinity;
  for (let at = content.indexOf(edit.oldText); at !== -1; at = content.indexOf(edit.oldText, at + 1)) {
    const distance = Math.abs(content.slice(0, at).split("\n").length - nearLine);
    if (distance < bestDistance) [best, bestDistance] = [at, distance];
  }
  if (best === -1) throw new Error("oldText was not found in the file");

  return content.slice(0, best) + edit.newText + content.slice(best + edit.oldText.length);
}

/**
 * Fixes a group of violations that come from the same line of source code.
 * Writes the file and returns one Fix per violation.
 */
export async function fixViolations(group: Violation[], repo: string, ask: AskModel, pageText = "", retry = false): Promise<Fix[]> {
  const [first] = group;
  const { file, line } = first.source!;
  const path = resolveInRepo(repo, file);
  const before = await readFile(path, "utf8");
  const image = await loadImage(first);

  const request = fixRequest(group, file, before, Boolean(image), pageText, retry);
  request.image = image;
  const edit = await ask<Edit>(image ? "vision" : "fix", request);

  const after = applyEdit(before, edit, line);
  await writeFile(path, after);
  const diff = createPatch(file, before, after);

  return group.map((violation) => ({ violationId: violation.id, file, diff, explanation: edit.explanation }));
}
