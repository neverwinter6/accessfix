// Compares the scan made before the edits with the one made after them. No AI here.

/**
 * Returns whether each supported finding is gone, and the rules that got worse.
 * When it is unclear which element a remaining finding refers to, it counts against the fix.
 */
function compareScans(before, after) {
  const broken = after.compileError
    ? "The page does not compile after the edits."
    : after.elementCount < before.elementCount / 2
      ? "Most of the page disappeared after the edits."
      : "";
  const supported = before.findings.filter(finding => finding.supported);
  // A broken page has no findings, so it must count as a failure.
  if (broken) return { broken, results: supported.map(finding => ({ finding, passed: false })), introduced: [] };

  const clean = html => html.replace(/\s(?:data-src|style)="[^"]*"/g, "");
  const sameTarget = (a, b) => a.target.join(" ") === b.target.join(" ");
  const sameHtml = (a, b) => clean(a.html) === clean(b.html);
  const still = new Set();
  let left = after.findings;
  // Pair each remaining finding with one from before: by selector, then by HTML, then by rule alone.
  for (const matches of [sameTarget, sameHtml, () => true]) {
    left = left.filter(now => {
      const match = before.findings.find(old => old.id === now.id && !still.has(old) && matches(old, now));
      if (match) still.add(match);
      return !match;
    });
  }
  return {
    broken,
    results: supported.map(finding => ({ finding, passed: !still.has(finding) })),
    // Best practice advice is not a WCAG failure, and a good fix can trigger it.
    introduced: [...new Set(left.filter(finding => !finding.bestPractice).map(finding => finding.id))]
  };
}
