// Scans and locates only: shows what would be fixed, without calling the model or changing files.
import { locate } from "./locator/locate.js";
import { scan } from "./scanner/scan.js";

const needsModel = async (): Promise<never> => {
  throw new Error("needs the model");
};

/** Scans a page and fills in the source of each violation. `unlocated` says why a source is missing, by violation id. */
export async function findIssues(url: string, repo: string) {
  const { violations, contrastIssues } = await scan(url);
  const unlocated = new Map<string, string>();
  for (const violation of violations) {
    try {
      violation.source = await locate(violation, repo, needsModel);
      if (!violation.source) unlocated.set(violation.id, "not found");
    } catch (error) {
      const { message } = error as Error;
      unlocated.set(violation.id, message === "needs the model" ? message : `error: ${message}`);
    }
  }
  return { violations, contrastIssues, unlocated };
}

export async function dryRun(url: string, repo: string): Promise<string> {
  const { violations, contrastIssues, unlocated } = await findIssues(url, repo);
  const lines = [`${url}: ${violations.length} violations, ${contrastIssues.length} contrast issues`];
  for (const { id, rule, source, selector } of violations) {
    const where = source ? `${source.file}:${source.line}` : unlocated.get(id)!;
    lines.push(`${id}  ${rule.padEnd(14)}  ${where.padEnd(20)}  ${selector}`);
  }
  return lines.join("\n");
}
