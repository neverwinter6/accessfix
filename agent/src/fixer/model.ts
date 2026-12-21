// The only place that calls the AI. Every other module receives an AskModel function.
import Anthropic from "@anthropic-ai/sdk";

export type ModelTask = "fix" | "vision" | "locate" | "report";

export type ModelRequest = {
  system: string;
  prompt: string;
  image?: Buffer; // PNG
  schema: Record<string, unknown>; // JSON schema of the expected answer
};

export type AskModel = <T>(task: ModelTask, request: ModelRequest) => Promise<T>;

const SONNET = "claude-sonnet-5-5";
const HAIKU = "claude-haiku-5-5";

function modelFor(task: ModelTask): string {
  const override = process.env[`ACCESSFIX_MODEL_${task.toUpperCase()}`];
  return override ?? (task === "fix" || task === "vision" ? SONNET : HAIKU);
}

// USD per million tokens, to show what a run costs.
const PRICES: Record<string, { input: number; output: number }> = {
  [SONNET]: { input: 2, output: 10 },
  [HAIKU]: { input: 0.1, output: 0.5 },
};

export const usage = { calls: 0, usd: 0 };

let client: Anthropic | undefined;

export const askModel: AskModel = async <T>(task: ModelTask, request: ModelRequest) => {
  client ??= new Anthropic();
  const model = modelFor(task);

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
    ...(model === SONNET && {
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default" as const,
    }),
  });

  const price = PRICES[model] ?? PRICES[SONNET];
  usage.calls += 1;
  usage.usd += (response.usage.input_tokens * price.input + response.usage.output_tokens * price.output) / 1e6;

  if (response.stop_reason !== "end_turn") {
    throw new Error(`Model ${model} stopped with "${response.stop_reason}"`);
  }
  const text = response.content.find((block) => block.type === "text");
  if (!text) throw new Error(`Model ${model} returned no text`);
  return JSON.parse(text.text) as T;
};
