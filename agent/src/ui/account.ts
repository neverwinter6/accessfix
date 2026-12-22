import { readFile, writeFile } from "node:fs/promises";

const KEY_LINE = /^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=/;

/** Returns the .env content with the key set, or removed when the key is empty. */
export function withApiKey(content: string, apiKey: string): string {
  const lines = content.split(/\r?\n/).filter((line) => !KEY_LINE.test(line));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  if (apiKey) lines.push(`ANTHROPIC_API_KEY=${JSON.stringify(apiKey)}`);
  return lines.length ? `${lines.join("\n")}\n` : "";
}

/** Saves the key in .env and uses it immediately. */
export async function saveApiKey(envFile: string, apiKey: string): Promise<boolean> {
  const current = await readFile(envFile, "utf8").catch(() => "");
  await writeFile(envFile, withApiKey(current, apiKey), { mode: 0o600 });
  if (apiKey) process.env.ANTHROPIC_API_KEY = apiKey;
  else delete process.env.ANTHROPIC_API_KEY;
  return Boolean(process.env.ANTHROPIC_API_KEY);
}
