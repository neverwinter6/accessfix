// Compares the page before and after the fixes.
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

/** True when more than 0.5% of the pixels changed or the page size changed. */
export function layoutChanged(before: Buffer, after: Buffer): boolean {
  const a = PNG.sync.read(before);
  const b = PNG.sync.read(after);
  if (a.width !== b.width || a.height !== b.height) return true;
  const changed = pixelmatch(a.data, b.data, undefined, a.width, a.height);
  return changed / (a.width * a.height) > 0.005;
}
