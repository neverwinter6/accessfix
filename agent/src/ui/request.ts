// Checks what the page sends before the server acts on it.
import type { IncomingHttpHeaders } from "node:http";
import { resolve } from "node:path";

export type Target = { url: string; repo: string; crawl: boolean; max?: number; keep: boolean };

/** Other websites open in the same browser must not be able to start a run. */
export function isLocalRequest(method: string | undefined, headers: IncomingHttpHeaders, port: number): boolean {
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  if (!hosts.includes(headers.host ?? "")) return false;
  if (method === "GET") return true;
  return method === "POST" && hosts.some((host) => headers.origin === `http://${host}`);
}

export function readTarget(body: Record<string, unknown>, cwd: string): Target {
  const url = String(body.url ?? "").trim();
  if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) {
    throw new Error("Write the full address of the site, for example http://localhost:5173");
  }
  const repo = String(body.repo ?? "").trim();
  if (!repo) throw new Error("Write the folder with the source code of the site.");
  const max = body.max === undefined ? undefined : Number(body.max);
  if (max !== undefined && !(Number.isInteger(max) && max > 0)) throw new Error("The number of edits must be 1 or more.");
  return { url, repo: resolve(cwd, repo), crawl: body.crawl === true, max, keep: body.keep === true };
}

export function cliArgs({ url, repo, crawl, max, keep }: Target): string[] {
  return [`--url=${url}`, `--repo=${repo}`, ...(max ? [`--max=${max}`] : []), ...(crawl ? ["--crawl"] : []), ...(keep ? ["--keep"] : [])];
}
