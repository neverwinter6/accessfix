// Compares the scan made after the fixes with the original one. No AI here.
import type { Scan } from "../scanner/scan.js";
import type { Verification, Violation } from "../types.js";
import { layoutChanged } from "./visual-diff.js";

const withoutDataSrc = (html: string) => html.replace(/\sdata-src="[^"]*"/g, "");

function isSameElement(a: Violation, b: Violation): boolean {
  if (a.rule !== b.rule) return false;
  return a.selector === b.selector || withoutDataSrc(a.html) === withoutDataSrc(b.html);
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
    const stillThere = after.violations.some((other) => isSameElement(violation, other));
    return { violationId: violation.id, passed: !stillThere, layoutChanged: changed };
  });
}
