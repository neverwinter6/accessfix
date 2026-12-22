import { readFile, writeFile } from "node:fs/promises";
import type { Provider } from "../fixer/model.js";

const KEY_LINE = /^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=/;
const PROVIDER_LINE = /^\s*(?:export\s+)?ACCESSFIX_PROVIDER\s*=/;

function replaceLine(content: string, pattern: RegExp, line?: string): string {
  const lines = content.split(/\r?\n/).filter((value) => !pattern.test(value));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  if (line) lines.push(line);
  return lines.length ? `${lines.join("\n")}\n` : "";
}

/** Returns the .env content with the key set, or removed when the key is empty. */
export function withApiKey(content: string, apiKey: string): string {
  return replaceLine(content, KEY_LINE, apiKey ? `ANTHROPIC_API_KEY=${JSON.stringify(apiKey)}` : undefined);
}

/** Returns the .env content with the selected model provider. */
export function withProvider(content: string, provider: Provider | ""): string {
  return replaceLine(content, PROVIDER_LINE, provider ? `ACCESSFIX_PROVIDER=${JSON.stringify(provider)}` : undefined);
}

/** Saves the key in .env and uses it immediately. */
export async function saveApiKey(envFile: string, apiKey: string): Promise<boolean> {
  const current = await readFile(envFile, "utf8").catch(() => "");
  await writeFile(envFile, withApiKey(current, apiKey), { mode: 0o600 });
  if (apiKey) process.env.ANTHROPIC_API_KEY = apiKey;
  else delete process.env.ANTHROPIC_API_KEY;
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Saves the provider in .env and uses it immediately. */
export async function saveProvider(envFile: string, provider: Provider): Promise<Provider> {
  const current = await readFile(envFile, "utf8").catch(() => "");
  await writeFile(envFile, withProvider(current, provider), { mode: 0o600 });
  process.env.ACCESSFIX_PROVIDER = provider;
  return provider;
}
