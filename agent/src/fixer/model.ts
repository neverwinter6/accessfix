// The only place that calls the AI. Every other module receives an AskModel function.
// The selected provider can be a local open model through Ollama or the Anthropic API.
import Anthropic from "@anthropic-ai/sdk";

export type ModelTask = "fix" | "vision" | "locate" | "report";

export type ModelRequest = {
  system: string;
  prompt: string;
  image?: Buffer; // PNG
  schema: Record<string, unknown>; // JSON schema of the expected answer
};

export type AskModel = <T>(task: ModelTask, request: ModelRequest) => Promise<T>;
export type Provider = "anthropic" | "ollama";

export type ModelStatus = {
  provider: "ollama";
  endpoint: string;
  models: Record<ModelTask, string>;
  available: boolean; // Ollama answers
  ready: boolean; // every needed model is installed
  missing: string[];
  error?: string;
};

const TASKS: ModelTask[] = ["fix", "vision", "locate", "report"];
const LOCAL_MODEL = "accessfix-qwen3.5-9b";
const API_SONNET = "claude-sonnet-5-5";
const API_HAIKU = "claude-haiku-5-5";
const TIMEOUT_MS = Number(process.env.ACCESSFIX_MODEL_TIMEOUT_MS ?? 10 * 60 * 1000);

const API_PRICES: Record<string, { input: number; output: number }> = {
  [API_SONNET]: { input: 2, output: 10 },
  [API_HAIKU]: { input: 0.1, output: 0.5 },
};

export const usage = { calls: 0, inputTokens: 0, outputTokens: 0, usd: 0 };

/** The UI saves ACCESSFIX_PROVIDER. Without one, a saved key selects Anthropic. */
export function provider(): Provider {
  const selected = process.env.ACCESSFIX_PROVIDER?.trim().toLowerCase();
  if (selected === "anthropic" || selected === "api") return "anthropic";
  if (selected === "ollama" || selected === "local" || selected === "open") return "ollama";
  return process.env.ANTHROPIC_API_KEY ? "anthropic" : "ollama";
}

/** OLLAMA_HOST can be a full URL or just host:port. */
export function ollamaEndpoint(): string {
  const host = process.env.OLLAMA_HOST?.trim() || "http://127.0.0.1:11434";
  return (host.startsWith("http") ? host : `http://${host}`).replace(/\/+$/, "");
}

export function modelFor(task: ModelTask): string {
  const specific = process.env[`ACCESSFIX_MODEL_${task.toUpperCase()}`];
  return specific || process.env.ACCESSFIX_MODEL || LOCAL_MODEL;
}

export function anthropicModelFor(task: ModelTask): string {
  const specific = process.env[`ACCESSFIX_ANTHROPIC_MODEL_${task.toUpperCase()}`];
  return specific || process.env.ACCESSFIX_ANTHROPIC_MODEL || (task === "fix" || task === "vision" ? API_SONNET : API_HAIKU);
}

/** Reads the installed models once per UI status request. */
export async function localModelStatus(): Promise<ModelStatus> {
  const endpoint = ollamaEndpoint();
  const models = Object.fromEntries(TASKS.map((task) => [task, modelFor(task)])) as Record<ModelTask, string>;
  const needed = [...new Set(Object.values(models))];
  const status: ModelStatus = { provider: "ollama", endpoint, models, available: false, ready: false, missing: needed };
  try {
    const response = await fetch(`${endpoint}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error(`Ollama answered ${response.status}`);
    const body = (await response.json()) as { models?: { name?: string; model?: string }[] };
    const installed = new Set((body.models ?? []).flatMap((model) => [model.name, model.model].filter(Boolean)));
    status.available = true;
    status.missing = needed.filter((model) => !installed.has(model) && !installed.has(`${model}:latest`));
    status.ready = status.missing.length === 0;
    if (!status.ready) status.error = `Missing local model${status.missing.length === 1 ? "" : "s"}: ${status.missing.join(", ")}`;
  } catch (error) {
    status.error = `Cannot reach Ollama at ${endpoint}. Start it with "ollama serve". (${(error as Error).message})`;
  }
  return status;
}

/** Ollama may still wrap a JSON answer in a markdown fence. */
export function parseModelJson(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    if (start === -1) throw new Error("The model did not return JSON");
    let depth = 0;
    for (let at = start; at < cleaned.length; at += 1) {
      if (cleaned[at] === "{") depth += 1;
      if (cleaned[at] === "}") depth -= 1;
      if (depth === 0) return JSON.parse(cleaned.slice(start, at + 1));
    }
    throw new Error("The model returned incomplete JSON");
  }
}

async function askOllama<T>(task: ModelTask, request: ModelRequest): Promise<T> {
  const model = modelFor(task);
  const endpoint = ollamaEndpoint();
  const message: { role: "user"; content: string; images?: string[] } = { role: "user", content: request.prompt };
  if (request.image) message.images = [request.image.toString("base64")];

  const response = await fetch(`${endpoint}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({
      model,
      stream: false,
      think: false, // answers are short JSON; thinking only makes local runs slower
      format: request.schema,
      messages: [{ role: "system", content: request.system }, message],
      options: { temperature: 0, seed: 0 },
    }),
  }).catch((error: Error) => {
    throw new Error(`Cannot reach Ollama at ${endpoint}. Start it with "ollama serve". (${error.message})`);
  });

  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    message?: { content?: string };
    prompt_eval_count?: number;
    eval_count?: number;
  };
  if (!response.ok || body.error) {
    throw new Error(`Model ${model} failed: ${body.error ?? `Ollama answered ${response.status}`}`);
  }

  usage.calls += 1;
  usage.inputTokens += body.prompt_eval_count ?? 0;
  usage.outputTokens += body.eval_count ?? 0;

  return parseModelJson(body.message?.content ?? "") as T;
}

async function askAnthropic<T>(task: ModelTask, request: ModelRequest): Promise<T> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("Add an Anthropic API key in Account & settings, or choose open models.");
  const client = new Anthropic({ apiKey });
  const model = anthropicModelFor(task);

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (request.image) {
    content.push({
      type: "image",
      source: { type: "base64", media_type: "image/png", data: request.image.toString("base64") },
    });
  }
  content.push({ type: "text", text: request.prompt });

  const response = await client.beta.messages.create({
    model,
    max_tokens: 16000,
    system: request.system,
    messages: [{ role: "user", content }],
    output_config: { format: { type: "json_schema", schema: request.schema } },
    // If Sonnet declines a request, let the API retry it on a fallback model.
    ...(model === API_SONNET && {
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default" as const,
    }),
  });

  const price = API_PRICES[model] ?? API_PRICES[API_SONNET];
  usage.calls += 1;
  usage.inputTokens += response.usage.input_tokens;
  usage.outputTokens += response.usage.output_tokens;
  usage.usd += (response.usage.input_tokens * price.input + response.usage.output_tokens * price.output) / 1e6;

  if (response.stop_reason !== "end_turn") {
    throw new Error(`Model ${model} stopped with "${response.stop_reason}"`);
  }
  const text = response.content.find((block) => block.type === "text");
  if (!text) throw new Error(`Model ${model} returned no text`);
  return JSON.parse(text.text) as T;
}

export const askModel: AskModel = <T>(task: ModelTask, request: ModelRequest) =>
  provider() === "anthropic" ? askAnthropic<T>(task, request) : askOllama<T>(task, request);
