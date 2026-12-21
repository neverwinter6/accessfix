// For images, the model looks at a screenshot of the element to write the alt text.
import { readFile } from "node:fs/promises";
import type { Violation } from "../types.js";

export async function loadImage(violation: Violation): Promise<Buffer | undefined> {
  if (violation.rule !== "image-alt" || !violation.screenshot) return undefined;
  return readFile(violation.screenshot);
}
