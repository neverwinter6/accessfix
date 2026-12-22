// Decides which edits a run needs. No AI and no changes here.
import { coveredByImageFix } from "./fixer/covered.js";
import type { Violation } from "./types.js";

/** Groups located violations into edits: one group is one change in the code, and one model call. */
export function planEdits(violations: Violation[], only?: string[]) {
  // Violations from the same line of code (e.g. a .map) get a single edit.
  const groups = new Map<string, Violation[]>();
  for (const violation of violations) {
    if (!violation.source) continue;
    const key = `${violation.rule} ${violation.source.file}:${violation.source.line}`;
    groups.set(key, [...(groups.get(key) ?? []), violation]);
  }

  // A link or button that only needs its image described is fixed by the image-alt edit.
  const covered: Map<string, string> = !only || only.includes("image-alt") ? coveredByImageFix(violations) : new Map();
  for (const [key, group] of groups) {
    if (group.every((v) => covered.has(v.id))) groups.delete(key);
  }

  // Images first, so their alt text is already in place for the other edits.
  const edits = [...groups.values()]
    .sort((a, b) => Number(b[0].rule === "image-alt") - Number(a[0].rule === "image-alt"))
    .filter((group) => !only || only.includes(group[0].rule));
  return { edits, covered };
}
