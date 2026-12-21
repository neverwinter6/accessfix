// Scans and locates only: shows what would be fixed, without calling the model or changing files.
import { locate } from "./locator/locate.js";
import { scan } from "./scanner/scan.js";

const needsModel = async (): Promise<never> => {
  throw new Error("needs the model");
};

export async function dryRun(url: string, repo: string): Promise<string> {
  const { violations, contrastIssues } = await scan(url);
  const lines = [`${url}: ${violations.length} violations, ${contrastIssues.length} contrast issues`];

  for (const violation of violations) {
    const where = await locate(violation, repo, needsModel).then(
      (source) => (source ? `${source.file}:${source.line}` : "not found"),
      (error: Error) => (error.message === "needs the model" ? "needs the model" : `error: ${error.message}`),
    );
    lines.push(`${violation.id}  ${violation.rule.padEnd(14)}  ${where.padEnd(20)}  ${violation.selector}`);
  }
  return lines.join("\n");
}
