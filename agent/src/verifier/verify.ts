// Compares the scan made after the fixes with the original one. No AI here.
import type { Scan } from "../scanner/scan.js";
import type { Verification, Violation } from "../types.js";
import { layoutChanged } from "./visual-diff.js";

const withoutDataSrc = (html: string) => html.replace(/\sdata-src="[^"]*"/g, "");

function isSameElement(a: Violation, b: Violation, all: Violation[]): boolean {
  if (a.rule !== b.rule) return false;
  if (a.selector === b.selector) return true;
  // The selector can change after a fix. The HTML identifies an element only if no other one looks the same.
  const html = withoutDataSrc(a.html);
  const unique = all.filter((v) => v.rule === a.rule && withoutDataSrc(v.html) === html).length === 1;
  return unique && html === withoutDataSrc(b.html);
}

/** Rules with more problems after the fixes than before: the fixes introduced them. */
export function newIssues(before: Scan, after: Scan | Error): string[] {
  if (after instanceof Error) return [];
  return Object.keys(after.issueCounts).filter((rule) => after.issueCounts[rule] > (before.issueCounts[rule] ?? 0));
}

export function verify(before: Scan, after: Scan | Error, fixed: Violation[]): Verification[] {
  // A page that no longer loads has no violations, so it must count as a failure.
  const broken =
    after instanceof Error
      ? after.message
      : after.elementCount < before.elementCount / 2
        ? "Most of the page disappeared after the fix"
        : undefined;

  const changed = !(after instanceof Error) && layoutChanged(before.screenshot, after.screenshot);

  return fixed.map((violation) => {
    if (after instanceof Error || broken) {
      return { violationId: violation.id, passed: false, layoutChanged: changed, notes: broken };
    }
    const stillThere = after.violations.some((other) => isSameElement(violation, other, before.violations));
    return { violationId: violation.id, passed: !stillThere, layoutChanged: changed };
  });
}
