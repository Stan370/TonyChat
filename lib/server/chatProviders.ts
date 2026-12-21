// Server-only: streaming adapters for each model provider.
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import { apiModelId } from "@/lib/modelConfig";
import { toAnthropicMessages, toGeminiContents, toOpenAIMessages, type NormalizedMessage } from "@/lib/messageFormat";
import { PROVIDERS, type ModelProvider } from "@/lib/providers";
import type { ModelProviderConfig } from "@/lib/types";
import { markServerProviderUnhealthy, type ProviderCredentials } from "./providerAuth";

export { getServerAvailability as getAvailability } from "./providerAuth";

export interface ProviderRequest {
  config: ModelProviderConfig;
  systemPrompt?: string;
  /** Alternating normalized history that starts and ends with a user message. */
  messages: NormalizedMessage[];
  temperature?: number;
  signal?: AbortSignal;
}

/**
 * Each adapter awaits the upstream connection before returning, so auth,
 * model-not-found and rate-limit errors surface as a thrown error (and become
 * a proper HTTP status) instead of a broken stream.
 */
type ProviderAdapter = (req: ProviderRequest, credentials: ProviderCredentials) => Promise<AsyncIterable<string>>;

const TRUNCATED_NOTE = "\n\n[Response truncated: the model reached its output limit.]";
const REFUSAL_NOTE = "\n\n[The model declined to continue this response.]";
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://tony-chat-nine.vercel.app";

export class ChatError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const streamClaude: ProviderAdapter = async (req, credentials) => {
  const client = new Anthropic({
    apiKey: credentials.apiKey,
    baseURL: credentials.baseURL || undefined,
  });
  const { config } = req;
  const temp = req.temperature ?? config.temperature;

  const stream = await client.messages.create(
    {
      model: apiModelId(config),
      max_tokens: config.maxTokens ?? 64000,
      ...(req.systemPrompt ? { system: req.systemPrompt } : {}),
      messages: toAnthropicMessages(req.messages) as Anthropic.MessageParam[],
      ...(temp !== undefined ? { temperature: temp } : {}),
      stream: true,
    },
    { signal: req.signal },
  );

  return (async function* () {
    let stopReason: string | null | undefined;
    let thinking = false;
    for await (const event of stream) {
      if (event.type === "content_block_delta") {
        const delta = event.delta as { type: string; text?: string; thinking?: string };
        if (delta.type === "thinking_delta" && delta.thinking) {
          if (!thinking) {
            thinking = true;
            yield "<think>";
          }
          yield delta.thinking;
        } else if (delta.type === "text_delta" && delta.text) {
          if (thinking) {
            thinking = false;
            yield "</think>\n\n";
          }
          yield delta.text;
        }
      } else if (event.type === "message_delta") {
        stopReason = event.delta.stop_reason;
      }
    }
    if (thinking) yield "</think>\n\n";
    if (stopReason === "refusal") yield REFUSAL_NOTE;
    else if (stopReason === "max_tokens") yield TRUNCATED_NOTE;
  })();
};

/**
 * Turns an OpenAI-style chunk stream into text. Reasoning deltas
 * (`reasoning_content` / `reasoning`, sent by DeepSeek, GLM, GPT-OSS and
 * others) are wrapped in <think>…</think> so the UI can show them collapsed.
 */
async function* chunkText(stream: AsyncIterable<OpenAI.Chat.ChatCompletionChunk>) {
  let finishReason: string | null | undefined;
  let thinking = false;
  let answered = false;
  for await (const chunk of stream) {
    const choice = chunk.choices[0];
    const delta = (choice?.delta ?? {}) as { content?: string | null; reasoning_content?: string | null; reasoning?: string | null };
    const reasoning = delta.reasoning_content ?? delta.reasoning;
    if (reasoning && !answered) {
      if (!thinking) {
        thinking = true;
        yield "<think>";
      }
      yield reasoning;
    }
    if (delta.content) {
      if (thinking) {
        thinking = false;
        yield "</think>\n\n";
      }
      answered = true;
      yield delta.content;
    }
    if (choice?.finish_reason) finishReason = choice.finish_reason;
  }
  if (thinking) yield "</think>\n\n";
  if (finishReason === "length") yield TRUNCATED_NOTE;
  else if (finishReason === "content_filter") yield REFUSAL_NOTE;
}

const streamOpenAI: ProviderAdapter = async (req, credentials) => {
  const client = new OpenAI({
    apiKey: credentials.apiKey,
    baseURL: credentials.baseURL || undefined,
    organization: credentials.byok ? undefined : process.env.OPENAI_ORG_ID || undefined,
  });
  const { config } = req;
  const temp = req.temperature ?? config.temperature;

  const stream = await client.chat.completions.create(
    {
      model: apiModelId(config),
      messages: toOpenAIMessages(req.messages, req.systemPrompt) as OpenAI.Chat.ChatCompletionMessageParam[],
      // Modern GPT-5/GPT-6 models use max_completion_tokens (covering reasoning + output).
      max_completion_tokens: config.maxTokens ?? 32000,
      ...(temp !== undefined ? { temperature: temp } : {}),
      ...(config.topP !== undefined ? { top_p: config.topP } : {}),
      stream: true,
    },
    { signal: req.signal },
  );
  return chunkText(stream);
};

/** OpenRouter, DeepSeek, xAI, Groq, Mistral, Zhipu, SiliconFlow, Ollama and Custom speak OpenAI chat format. */
const streamCompatible: ProviderAdapter = async (req, credentials) => {
  const { config } = req;
  const temp = req.temperature ?? config.temperature;
  const client = new OpenAI({
    apiKey: credentials.apiKey || "none",
    baseURL: credentials.baseURL,
    maxRetries: 1,
    defaultHeaders: config.modelProvider === "openrouter" ? { "HTTP-Referer": SITE_URL, "X-Title": "TonyChat" } : undefined,
  });
  const create = (withLimit: boolean) =>
    client.chat.completions.create(
      {
        model: apiModelId(config),
        messages: toOpenAIMessages(req.messages, req.systemPrompt) as OpenAI.Chat.ChatCompletionMessageParam[],
        ...(withLimit && config.maxTokens ? { max_tokens: config.maxTokens } : {}),
        ...(temp !== undefined ? { temperature: temp } : {}),
        stream: true,
      },
      { signal: req.signal },
    );

  try {
    return chunkText(await create(true));
  } catch (error) {
    // Free models often have smaller output limits than our default; retry once without a cap.
    const status = error instanceof OpenAI.APIError ? error.status ?? 0 : 0;
    if (config.maxTokens && [400, 413, 422].includes(status) && /token|context|too large|length/i.test((error as Error).message)) {
      return chunkText(await create(false));
    }
    throw error;
  }
};

const streamGemini: ProviderAdapter = async (req, credentials) => {
  const ai = new GoogleGenAI({
    apiKey: credentials.apiKey ?? "",
    ...(credentials.baseURL && credentials.baseURL !== "https://generativelanguage.googleapis.com"
      ? { httpOptions: { baseUrl: credentials.baseURL } }
      : {}),
  });
  const { config } = req;
  const temp = req.temperature ?? config.temperature;

  const stream = await ai.models.generateContentStream({
    model: apiModelId(config),
    contents: toGeminiContents(req.messages),
    config: {
      ...(req.systemPrompt ? { systemInstruction: req.systemPrompt } : {}),
      maxOutputTokens: config.maxTokens ?? 65536,
      ...(temp !== undefined ? { temperature: temp } : {}),
      ...(config.topP !== undefined ? { topP: config.topP } : {}),
      abortSignal: req.signal,
    },
  });

  return (async function* () {
    let finishReason: string | undefined;
    let thinking = false;
    for await (const chunk of stream) {
      const candidate = chunk.candidates?.[0];
      if (candidate?.finishReason) finishReason = String(candidate.finishReason);
      for (const part of candidate?.content?.parts ?? []) {
        const typed = part as { text?: string; thought?: boolean };
        if (!typed.text) continue;
        if (typed.thought) {
          if (!thinking) {
            thinking = true;
            yield "<think>";
          }
          yield typed.text;
        } else {
          if (thinking) {
            thinking = false;
            yield "</think>\n\n";
          }
          yield typed.text;
        }
      }
    }
    if (thinking) yield "</think>\n\n";
    if (finishReason === "MAX_TOKENS") yield TRUNCATED_NOTE;
    else if (finishReason && !["STOP", "FINISH_REASON_UNSPECIFIED"].includes(finishReason)) yield REFUSAL_NOTE;
  })();
};

const ADAPTERS: Record<(typeof PROVIDERS)[ModelProvider]["api"], ProviderAdapter> = {
  anthropic: streamClaude,
  openai: streamOpenAI,
  gemini: streamGemini,
  "openai-compatible": streamCompatible,
};

function errorStatus(error: unknown): number | undefined {
  if (error instanceof Anthropic.APIError) return error.status;
  if (error instanceof OpenAI.APIError) return error.status;
  const status = (error as { status?: unknown; code?: unknown })?.status;
  if (typeof status === "number") return status;
  return undefined;
}

/** Translate an upstream SDK error into a clear, user-facing ChatError. */
export function toChatError(error: unknown, provider: ModelProvider, model: string, byok = false): ChatError {
  if (error instanceof ChatError) return error;
  const status = errorStatus(error);
  const label = PROVIDERS[provider].label;
  const detail = (error instanceof Error ? error.message : String(error)).slice(0, 300);
  const freeTier = PROVIDERS[provider].pricing !== "paid";
  switch (status) {
    case 401:
    case 403:
      if (!byok) {
        markServerProviderUnhealthy(provider);
        return new ChatError(
          `This server's ${label} key is currently unavailable. Add your own API key in Settings (free providers like Google Gemini, OpenRouter, or Groq take ~1 min) to keep chatting.`,
          503,
        );
      }
      return new ChatError(`${label} rejected your API key. Update your key in Settings.`, 401);
    case 402:
      if (!byok) {
        markServerProviderUnhealthy(provider);
        return new ChatError(
          `This server's ${label} key is out of credit. Add your own API key in Settings (free providers like Google Gemini, OpenRouter, or Groq take ~1 min) to keep chatting.`,
          503,
        );
      }
      return new ChatError(`${label} says the account is out of credit: ${detail}`, 402);
    case 404:
      return new ChatError(`Model "${model}" isn't available on ${label} right now. Pick another model.`, 404);
    case 413:
    case 429:
      if (!byok && /insufficient_quota|exceeded your current quota|billing|check your plan|account.*deactivated/i.test(detail)) {
        markServerProviderUnhealthy(provider);
        return new ChatError(
          `This server's ${label} key has no remaining quota. Add your own API key in Settings (free providers like Google Gemini, OpenRouter, or Groq take ~1 min) to keep chatting.`,
          503,
        );
      }
      return new ChatError(
        freeTier
          ? `${label}'s free-tier rate limit was reached. Wait a moment or switch to another model. (${detail})`
          : `${label} is rate limiting requests. Try again shortly.`,
        429,
      );
    case 400:
      if (!byok && /API_KEY_INVALID|API key not valid|invalid[_ ]api[_ ]key/i.test(detail)) {
        markServerProviderUnhealthy(provider);
        return new ChatError(
          `This server's ${label} key is invalid. Add your own API key in Settings to keep chatting.`,
          503,
        );
      }
      return new ChatError(`${label} rejected the request: ${detail}`, 400);
    default:
      return new ChatError(`The ${label} request failed: ${detail}`, 502);
  }
}

export async function openProviderStream(req: ProviderRequest, credentials: ProviderCredentials): Promise<AsyncIterable<string>> {
  const provider = req.config.modelProvider;
  try {
    return await ADAPTERS[PROVIDERS[provider].api](req, credentials);
  } catch (error) {
    throw toChatError(error, provider, req.config.model, credentials.byok);
  }
}
