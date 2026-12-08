import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

/**
 * Thin wrapper around the Claude API for JSON-shaped generation.
 * Credentials: ANTHROPIC_API_KEY in .env.local, or an `ant auth login` profile.
 * If neither is present, callers fall back to templates.
 */

export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

let client: Anthropic | null = null;

export function claudeConfigured(): boolean {
  return Boolean(
    process.env.ANTHROPIC_API_KEY ||
      process.env.ANTHROPIC_AUTH_TOKEN ||
      process.env.ANTHROPIC_PROFILE ||
      process.env.SHOTEX_USE_ANT_PROFILE,
  );
}

function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

export class ClaudeError extends Error {}

/**
 * Ask Claude for JSON matching `schema`. Uses structured outputs so the reply is
 * schema-valid JSON, then validates with zod. Server-side refusal fallbacks are on.
 */
export async function generateJson<T extends z.ZodType>(opts: {
  system: string;
  prompt: string;
  schema: T;
  jsonSchema: Record<string, unknown>;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<z.infer<T>> {
  if (!claudeConfigured()) {
    throw new ClaudeError("Claude is not configured. Set ANTHROPIC_API_KEY in .env.local.");
  }
  let response;
  try {
    response = await getClient().beta.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: opts.maxTokens ?? 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
      output_config: {
        effort: opts.effort ?? "medium",
        format: { type: "json_schema", schema: opts.jsonSchema },
      },
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new ClaudeError("Claude API key was rejected. Check ANTHROPIC_API_KEY.");
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new ClaudeError("Claude rate limit hit. Try again in a minute.");
    }
    if (err instanceof Anthropic.APIError) {
      throw new ClaudeError(`Claude API error (${err.status ?? "?"}): ${err.message}`);
    }
    throw err;
  }

  if (response.stop_reason === "refusal") {
    throw new ClaudeError("Claude declined this request. Try rewording the topic or description.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new ClaudeError("Claude's reply was cut off. Try asking for fewer items.");
  }
  const text = response.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ClaudeError("Claude returned something that wasn't valid JSON.");
  }
  const result = opts.schema.safeParse(parsed);
  if (!result.success) {
    throw new ClaudeError("Claude's reply didn't match the expected shape.");
  }
  return result.data;
}
