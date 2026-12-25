"use client";

// Zero-Trust Browser-Direct BYOK client:
// Talks directly from the user's browser to CORS-friendly providers (OpenRouter,
// Google Gemini, Anthropic, Groq, Mistral, local Ollama, and Custom endpoints).
// API keys NEVER leave the browser when Direct Mode is active.

import { apiModelId, modelRef } from "@/lib/modelConfig";
import { normalizeChatMessages, toAnthropicMessages, toGeminiContents, toOpenAIMessages } from "@/lib/messageFormat";
import { PROVIDERS, type ModelProvider } from "@/lib/providers";
import type { ChatMessage, ModelProviderConfig } from "@/lib/types";

const NON_CHAT =
  /embed|whisper|tts|speech|audio|transcri|guard|safeguard|moderation|safety|ocr|rerank|orpheus|playai|lyria|image|flux|diffusion|kolors|voxtral|dall-e|sora|veo|imagen|realtime/i;

export interface DirectCredentials {
  provider: ModelProvider;
  apiKey?: string;
  baseURL?: string;
  region?: string;
}

export interface DirectVerifyResult {
  ok: boolean;
  message: string;
  models?: ModelProviderConfig[];
  /** True when the browser couldn't connect due to CORS/network so caller may try proxy. */
  corsOrNetwork?: boolean;
}

export function resolveDirectBaseURL(creds: DirectCredentials): string {
  const info = PROVIDERS[creds.provider];
  if (creds.baseURL?.trim()) return creds.baseURL.trim().replace(/\/+$/, "");
  if (creds.region && info.regions?.[creds.region]) return info.regions[creds.region].baseURL.replace(/\/+$/, "");
  return (info.baseURL ?? "").replace(/\/+$/, "");
}

/** Verify a visitor's key directly from the browser (key never touches TonyChat's server). */
export async function verifyKeyDirect(creds: DirectCredentials): Promise<DirectVerifyResult> {
  const info = PROVIDERS[creds.provider];
  const base = resolveDirectBaseURL(creds);
  if (!base) return { ok: false, message: "Enter a Base URL first." };

  const rejected = { ok: false, message: `${info.label} rejected this key. Check that it was copied completely.` };

  try {
    if (info.api === "gemini") {
      const res = await fetch(`${base}/v1beta/models?pageSize=100`, {
        headers: { "x-goog-api-key": creds.apiKey ?? "" },
      });
      if (res.status === 401 || res.status === 403) return rejected;
      const body = await res.json().catch(() => null);
      if (!res.ok) return { ok: false, message: body?.error?.message || rejected.message };
      const models: ModelProviderConfig[] = (Array.isArray(body?.models) ? body.models : [])
        .filter((m: any) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
        .map((m: any) => ({ raw: m, apiId: String(m.name ?? "").replace(/^models\//, "") }))
        .filter(({ apiId }: { apiId: string }) => /^(gemini|gemma)/i.test(apiId) && !NON_CHAT.test(apiId))
        .slice(0, 80)
        .map(({ raw, apiId }: { raw: any; apiId: string }) => ({
          modelProvider: "gemini" as const,
          model: apiId,
          apiModel: apiId,
          label: raw.displayName || apiId,
          contextK: raw.inputTokenLimit ? Math.round(raw.inputTokenLimit / 1000) : undefined,
          maxTokens: raw.outputTokenLimit ? Math.min(raw.outputTokenLimit, 65536) : info.maxTokens,
          free: /flash|hydrogen|gemma/i.test(apiId),
          vision: /gemini|gemma-4/i.test(apiId),
          discovered: true,
        }));
      return { ok: true, message: "Verified directly with Google AI Studio (Zero-Trust).", models };
    }

    if (info.api === "anthropic") {
      const res = await fetch(`${base}/v1/models?limit=50`, {
        headers: {
          "x-api-key": creds.apiKey ?? "",
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
      });
      if (res.status === 401 || res.status === 403) return rejected;
      const body = await res.json().catch(() => null);
      if (!res.ok) return { ok: false, message: body?.error?.message || rejected.message };
      const models: ModelProviderConfig[] = (Array.isArray(body?.data) ? body.data : [])
        .filter((m: any) => typeof m.id === "string" && m.id.startsWith("claude"))
        .map((m: any) => ({
          modelProvider: "claude" as const,
          model: m.id,
          apiModel: m.id,
          label: m.display_name || m.id,
          vision: true,
          reasoning: true,
          discovered: true,
          maxTokens: info.maxTokens,
        }));
      return { ok: true, message: "Verified directly with Anthropic (Zero-Trust).", models };
    }

    // OpenRouter check + public free list
    if (creds.provider === "openrouter") {
      const keyRes = await fetch(`${base}/key`, {
        headers: { Authorization: `Bearer ${creds.apiKey ?? ""}` },
      });
      if (keyRes.status === 401 || keyRes.status === 403 || !keyRes.ok) return rejected;
      const listRes = await fetch(`${base}/models`);
      const listBody = await listRes.json().catch(() => null);
      const cap = info.maxTokens ?? 16000;
      const models: ModelProviderConfig[] = (Array.isArray(listBody?.data) ? listBody.data : [])
        .filter((m: any) => m.id === "openrouter/free" || String(m.id ?? "").endsWith(":free"))
        .filter((m: any) => ((m.architecture?.modality ?? "->text").split("->")[1] === "text") && !NON_CHAT.test(m.id))
        .map((m: any) => ({
          modelProvider: "openrouter" as const,
          model: `openrouter:${m.id}`,
          apiModel: m.id,
          label: m.id === "openrouter/free" ? "Free router (auto)" : String(m.name ?? m.id).replace(/^[^:]+:\s*/, ""),
          description: m.context_length ? `${Math.round(m.context_length / 1000)}K context · ${m.id}` : m.id,
          contextK: m.context_length ? Math.round(m.context_length / 1000) : undefined,
          vision: String(m.architecture?.modality ?? "").split("->")[0].includes("image"),
          free: true,
          discovered: true,
          default: m.id === "openrouter/free" || undefined,
          maxTokens: m.top_provider?.max_completion_tokens ? Math.min(cap, m.top_provider.max_completion_tokens) : cap,
        }));
      return { ok: true, message: "Verified directly with OpenRouter (Zero-Trust).", models };
    }

    // OpenAI-compatible GET /models (Groq, Mistral, Ollama, Custom, etc.)
    const headers: Record<string, string> = creds.apiKey?.trim() ? { Authorization: `Bearer ${creds.apiKey.trim()}` } : {};
    const res = await fetch(`${base}/models`, { headers });
    if (res.status === 401 || res.status === 403) return rejected;
    if (!res.ok) {
      return {
        ok: true,
        message: `Saved in Direct Mode. ${info.label} didn't expose /models (HTTP ${res.status}); add a model ID below or test in chat.`,
      };
    }
    const body = await res.json().catch(() => null);
    const list: any[] = Array.isArray(body?.data) ? body.data : Array.isArray(body?.models) ? body.models : [];
    const models: ModelProviderConfig[] = list
      .map(m => ({ id: typeof m === "string" ? m : String(m.id ?? m.name ?? ""), active: m.active }))
      .filter(m => m.id && m.active !== false && !NON_CHAT.test(m.id))
      .filter(m => creds.provider !== "mistral" || m.id.endsWith("-latest"))
      .slice(0, 60)
      .map(m => ({
        modelProvider: creds.provider,
        model: modelRef(creds.provider, m.id),
        apiModel: m.id,
        label: m.id,
        description: creds.provider === "ollama" ? "Local Ollama (direct from browser)" : creds.provider === "custom" ? "Custom endpoint model" : undefined,
        free: info.pricing !== "paid",
        discovered: true,
        maxTokens: info.maxTokens,
      }));
    return { ok: true, message: `Connected directly to ${info.label} (Zero-Trust).`, models };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "network error";
    const ollamaHint =
      creds.provider === "ollama"
        ? " Start Ollama with OLLAMA_ORIGINS=* ollama serve so your browser can reach localhost."
        : "";
    return {
      ok: false,
      corsOrNetwork: true,
      message: `Browser couldn't reach ${info.label} directly (${msg}).${ollamaHint}`,
    };
  }
}

/** Iterate SSE `data: ...` payloads from a Fetch Response body. */
async function* iterateSSE(response: Response): AsyncGenerator<string> {
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        yield payload;
      }
    }
    if (buffer.startsWith("data:")) {
      const payload = buffer.slice(5).trim();
      if (payload && payload !== "[DONE]") yield payload;
    }
  } finally {
    reader.releaseLock();
  }
}

function httpError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

/** Stream chat completion directly from the browser to the provider API. */
export async function* streamChatDirect(params: {
  config: ModelProviderConfig;
  credentials: DirectCredentials;
  systemPrompt?: string;
  messages: ChatMessage[];
  temperature?: number;
  signal?: AbortSignal;
}): AsyncGenerator<string> {
  const { config, credentials, systemPrompt, temperature, signal } = params;
  const info = PROVIDERS[config.modelProvider];
  const base = resolveDirectBaseURL(credentials);
  if (!base) throw new Error(`Missing endpoint URL for ${info.label}.`);

  const normalized = normalizeChatMessages(params.messages);
  const model = apiModelId(config);
  const temp = temperature ?? config.temperature;

  if (info.api === "gemini") {
    const res = await fetch(`${base}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": credentials.apiKey ?? "",
      },
      body: JSON.stringify({
        ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
        contents: toGeminiContents(normalized),
        generationConfig: {
          maxOutputTokens: config.maxTokens ?? 65536,
          ...(temp !== undefined ? { temperature: temp } : {}),
        },
      }),
      signal,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw httpError(err?.error?.message || `${info.label} returned HTTP ${res.status}.`, res.status);
    }
    let thinking = false;
    for await (const raw of iterateSSE(res)) {
      const chunk = JSON.parse(raw);
      const parts = chunk?.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        if (!part?.text) continue;
        if (part.thought) {
          if (!thinking) {
            thinking = true;
            yield "<think>";
          }
          yield part.text;
        } else {
          if (thinking) {
            thinking = false;
            yield "</think>\n\n";
          }
          yield part.text;
        }
      }
    }
    if (thinking) yield "</think>\n\n";
    return;
  }

  if (info.api === "anthropic") {
    const res = await fetch(`${base}/v1/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": credentials.apiKey ?? "",
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model,
        max_tokens: config.maxTokens ?? 64000,
        ...(systemPrompt ? { system: systemPrompt } : {}),
        messages: toAnthropicMessages(normalized),
        ...(temp !== undefined ? { temperature: temp } : {}),
        stream: true,
      }),
      signal,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw httpError(err?.error?.message || `${info.label} returned HTTP ${res.status}.`, res.status);
    }
    let thinking = false;
    for await (const raw of iterateSSE(res)) {
      const event = JSON.parse(raw);
      if (event.type === "content_block_delta") {
        if (event.delta?.type === "thinking_delta" && event.delta.thinking) {
          if (!thinking) {
            thinking = true;
            yield "<think>";
          }
          yield event.delta.thinking;
        } else if (event.delta?.type === "text_delta" && event.delta.text) {
          if (thinking) {
            thinking = false;
            yield "</think>\n\n";
          }
          yield event.delta.text;
        }
      }
    }
    if (thinking) yield "</think>\n\n";
    return;
  }

  // OpenAI-compatible SSE stream (OpenRouter, Groq, Mistral, Ollama, Custom)
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (credentials.apiKey?.trim()) headers.Authorization = `Bearer ${credentials.apiKey.trim()}`;
  if (config.modelProvider === "openrouter") {
    headers["HTTP-Referer"] = typeof window !== "undefined" ? window.location.origin : "https://tony-chat-nine.vercel.app";
    headers["X-Title"] = "TonyChat";
  }

  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages: toOpenAIMessages(normalized, systemPrompt),
      ...(config.maxTokens ? { max_tokens: config.maxTokens } : {}),
      ...(temp !== undefined ? { temperature: temp } : {}),
      stream: true,
    }),
    signal,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw httpError(err?.error?.message || err?.message || `${info.label} returned HTTP ${res.status}.`, res.status);
  }

  let thinking = false;
  let answered = false;
  for await (const raw of iterateSSE(res)) {
    const chunk = JSON.parse(raw);
    const delta = chunk?.choices?.[0]?.delta ?? {};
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
  }
  if (thinking) yield "</think>\n\n";
}
