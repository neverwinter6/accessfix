// A link or button whose only content is an image gets its name from the image's alt text.
import type { Violation } from "../types.js";

/** Maps the id of each such link or button to the id of the image-alt violation inside it. */
export function coveredByImageFix(violations: Violation[]): Map<string, string> {
  const covered = new Map<string, string>();
  const images = violations.filter((v) => v.rule === "image-alt" && v.source);

  for (const violation of violations) {
    if (violation.rule !== "link-name" && violation.rule !== "button-name") continue;
    const image = images.find((candidate) => violation.html.includes(candidate.html));
    if (image) covered.set(violation.id, image.id);
  }
  return covered;
}
