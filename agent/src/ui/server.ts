// Local web interface: npm run ui
// Finding problems is free and runs here. Fixing them starts the same command line as "npm run fix".
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { findIssues } from "../dry-run.js";
import { localModelStatus, provider } from "../fixer/model.js";
import { planEdits } from "../plan.js";
import { findPages } from "../scanner/crawl.js";
import type { Violation } from "../types.js";
import { saveApiKey, saveProvider } from "./account.js";
import { cliArgs, isLocalRequest, readTarget, type Target } from "./request.js";

const PORT = Number(process.env.ACCESSFIX_UI_PORT ?? 4400);
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const envFile = here("../../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const cwd = process.env.INIT_CWD ?? process.cwd();
const outDir = resolve(cwd, "out");

const FILES: Record<string, { path: string; type: string }> = {
  "/": { path: here("./index.html"), type: "text/html" },
  "/app.js": { path: here("./app.js"), type: "text/javascript" },
  "/theme.js": { path: here("./theme.js"), type: "text/javascript" },
  "/style.css": { path: here("./style.css"), type: "text/css" },
  "/inter.woff2": { path: here("./inter.woff2"), type: "font/woff2" },
  "/eb-garamond.woff2": { path: here("./eb-garamond.woff2"), type: "font/woff2" },
  "/eb-garamond-italic.woff2": { path: here("./eb-garamond-italic.woff2"), type: "font/woff2" },
  "/logo-mark.png": { path: here("./logo-mark.png"), type: "image/png" },
  "/logo-wordmark.png": { path: here("./logo-wordmark.png"), type: "image/png" },
  "/favicon.png": { path: here("./favicon.png"), type: "image/png" },
  "/startup-light.webp": { path: here("./startup-light.webp"), type: "image/webp" },
  "/startup-dark.webp": { path: here("./startup-dark.webp"), type: "image/webp" },
};

// Two runs at once would edit the same files.
let busy = false;
let agent: ChildProcess | undefined;

const json = (response: ServerResponse, status: number, body: unknown) =>
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

async function readText(request: IncomingMessage): Promise<string> {
  let text = "";
  for await (const chunk of request) text += chunk;
  return text;
}

async function readBody(request: IncomingMessage): Promise<Target> {
  const target = readTarget(JSON.parse(await readText(request)), cwd);
  if (!statSync(target.repo, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`Folder not found: ${target.repo}`);
  await fetch(target.url).catch(() => {
    throw new Error(`Nothing answers at ${target.url}. Start the site first, then try again.`);
  });
  return target;
}

/** Lists the edits a run would make, without the model. */
async function find({ url, repo, crawl }: Target) {
  const pages = crawl ? await findPages(url) : [url];
  const violations: Violation[] = [];
  const contrast = new Set<string>();
  for (const page of pages) {
    const found = await findIssues(page, repo);
    for (const violation of found.violations) {
      violation.id = `v-${violations.length + 1}`;
      violations.push(violation);
    }
    for (const issue of found.contrastIssues) contrast.add(issue);
  }
  const { edits } = planEdits(violations);
  return {
    pages: pages.length,
    violations: violations.length,
    contrast: contrast.size,
    edits: edits.map((group) => ({ rule: group[0].rule, ...group[0].source, places: group.length })),
    unlocated: violations.filter((violation) => !violation.source).length,
  };
}

/** Runs the agent and streams its output, one JSON object per line. */
function fix(target: Target, response: ServerResponse): Promise<void> {
  const args = ["--import", import.meta.resolve("tsx"), here("../index.ts"), ...cliArgs(target)];
  const child = spawn(process.execPath, args, { env: { ...process.env, INIT_CWD: cwd } });
  agent = child;
  const send = (message: unknown) => response.write(`${JSON.stringify(message)}\n`);
  response.writeHead(200, { "content-type": "application/x-ndjson" });
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on("line", (line) => send({ line }));
  }
  // The tab was closed: the agent restores the source files when it is interrupted.
  response.on("close", () => child.kill("SIGINT"));
  return new Promise((done) => {
    child.on("error", (error) => send({ line: error.message }));
    child.on("close", (code) => {
      agent = undefined;
      send({ done: true, ok: code === 0 });
      response.end();
      done();
    });
  });
}

const server = createServer(async (request, response) => {
  if (!isLocalRequest(request.method, request.headers, PORT)) return json(response, 403, { error: "Forbidden" });
  const path = new URL(request.url ?? "/", "http://localhost").pathname;

  if (request.method === "GET") {
    if (path === "/api/status") {
      const local = await localModelStatus();
      return json(response, 200, {
        busy,
        provider: provider(),
        hasKey: Boolean(process.env.ANTHROPIC_API_KEY),
        local,
      });
    }
    if (path === "/report") {
      const content = await readFile(join(outDir, "report.html"), "utf8").catch(() => undefined);
      if (!content) return json(response, 404, { error: "Not found" });
      const theme = new URL(request.url ?? "/", "http://localhost").searchParams.get("theme") === "dark" ? "dark" : "light";
      const themed = content.replace(/<html(\s[^>]*)?>/i, (_match, attrs = "") => `<html${attrs} data-theme="${theme}">`);
      return response
        .writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "content-security-policy": "default-src 'self'; img-src 'self' data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'none'",
        })
        .end(themed);
    }
    const file = FILES[path];
    const content = file && (await readFile(file.path).catch(() => undefined));
    if (!content) return json(response, 404, { error: "Not found" });
    return response
      .writeHead(200, {
        "content-type": file.type.startsWith("text/") ? `${file.type}; charset=utf-8` : file.type,
        "cache-control": "no-store",
        "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'",
      })
      .end(content);
  }

  if (path === "/api/settings") {
    try {
      const body = JSON.parse(await readText(request)) as { provider?: unknown; apiKey?: unknown } | null;
      if (!body || typeof body !== "object") throw new Error("Invalid settings.");
      if (body.provider !== undefined && body.provider !== "anthropic" && body.provider !== "ollama") {
        throw new Error("Choose open models or an API key.");
      }
      if (body.apiKey !== undefined && typeof body.apiKey !== "string") throw new Error("The API key must be text.");
      const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : undefined;
      if (apiKey && /[\r\n]/.test(apiKey)) throw new Error("The API key must be on one line.");
      if (body.provider !== undefined) await saveProvider(envFile, body.provider);
      if (apiKey !== undefined) await saveApiKey(envFile, apiKey);
      return json(response, 200, { provider: provider(), hasKey: Boolean(process.env.ANTHROPIC_API_KEY) });
    } catch (error) {
      return json(response, 400, { error: (error as Error).message });
    }
  }
  if (path === "/api/stop") {
    agent?.kill("SIGINT");
    return json(response, 200, {});
  }
  if (path !== "/api/find" && path !== "/api/fix") return json(response, 404, { error: "Not found" });
  if (busy) return json(response, 409, { error: "AccessFix is already working. Wait for it to finish." });
  busy = true;
  try {
    const target = await readBody(request);
    if (path === "/api/find") json(response, 200, await find(target));
    else await fix(target, response);
  } catch (error) {
    json(response, 400, { error: (error as Error).message });
  } finally {
    busy = false;
  }
});

// Only this computer can reach it: the interface can change files.
server.listen(PORT, "127.0.0.1", () => console.log(`AccessFix is ready: http://localhost:${PORT}`));
