// Server-only: discover current models from provider APIs, and verify visitor keys.
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { modelRef } from "@/lib/modelConfig";
import { PROVIDERS, type ModelProvider } from "@/lib/providers";
import type { ModelProviderConfig } from "@/lib/types";
import { keyTag, markServerProviderUnhealthy, serverBaseURL, type ProviderCredentials } from "./providerAuth";

const TTL_MS = 60 * 60 * 1000;
const HEALTH_TTL_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 8000;
const cache = new Map<string, { at: number; models: ModelProviderConfig[] }>();
const serverKeyVerifiedCache = new Map<string, number>();

export function _resetDiscoveryCache() {
  cache.clear();
  serverKeyVerifiedCache.clear();
}

function isAuthOrBillingFailure(status: number, body?: any): boolean {
  if (status === 401 || status === 403 || status === 402) return true;
  if (status === 400) {
    const text = JSON.stringify(body ?? "");
    if (/API_KEY_INVALID|API key not valid|invalid[_ ]api[_ ]key/i.test(text)) return true;
  }
  return false;
}

/** Ids that aren't chat models (speech, embeddings, safety classifiers, OCR, images, video). */
const NON_CHAT =
  /embed|whisper|tts|speech|audio|transcri|guard|safeguard|moderation|safety|ocr|rerank|orpheus|playai|lyria|image|flux|diffusion|kolors|voxtral|dall-e|sora|veo|imagen|realtime|babbage|davinci|computer-use-preview/i;

interface OpenRouterModel {
  id: string;
  name?: string;
  context_length?: number;
  architecture?: { modality?: string };
  top_provider?: { max_completion_tokens?: number | null };
}

async function getJSON(url: string, headers: Record<string, string> = {}): Promise<{ status: number; body: any }> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

/** OpenRouter's public model list, filtered to free text-output chat models. */
async function openRouterFree(baseURL: string): Promise<ModelProviderConfig[] | null> {
  const { status, body } = await getJSON(`${baseURL}/models`);
  if (status !== 200 || !Array.isArray(body?.data)) return null;
  const cap = PROVIDERS.openrouter.maxTokens ?? 16000;
  return (body.data as OpenRouterModel[])
    .filter(m => m.id === "openrouter/free" || m.id.endsWith(":free"))
    .filter(m => (m.architecture?.modality ?? "->text").split("->")[1] === "text" && !NON_CHAT.test(m.id))
    .map(m => {
      const maxOut = m.top_provider?.max_completion_tokens;
      const inputModality = (m.architecture?.modality ?? "").split("->")[0] ?? "";
      return {
        modelProvider: "openrouter" as const,
        model: `openrouter:${m.id}`,
        apiModel: m.id,
        label: m.id === "openrouter/free" ? "Free router (auto)" : (m.name ?? m.id).replace(/^[^:]+:\s*/, ""),
        description: m.context_length ? `${Math.round(m.context_length / 1000)}K context · ${m.id}` : m.id,
        contextK: m.context_length ? Math.round(m.context_length / 1000) : undefined,
        vision: inputModality.includes("image"),
        free: true,
        discovered: true,
        default: m.id === "openrouter/free" || undefined,
        maxTokens: maxOut ? Math.min(cap, maxOut) : cap,
      };
    });
}

/** Verify a server-side OpenRouter key (cached for HEALTH_TTL_MS) so broken keys aren't advertised. */
async function probeServerOpenRouterKey(baseURL: string, credentials: ProviderCredentials): Promise<void> {
  const key = `openrouter-key|${baseURL}`;
  const lastOk = serverKeyVerifiedCache.get(key);
  if (lastOk && Date.now() - lastOk < HEALTH_TTL_MS) return;
  const { status, body } = await getJSON(`${baseURL.replace(/\/+$/, "")}/key`, {
    Authorization: `Bearer ${credentials.apiKey ?? ""}`,
  });
  if (isAuthOrBillingFailure(status, body)) {
    markServerProviderUnhealthy("openrouter");
    serverKeyVerifiedCache.delete(key);
  } else if (status === 200) {
    serverKeyVerifiedCache.set(key, Date.now());
  }
}

/** OpenAI-style GET /models (OpenAI, DeepSeek, xAI, Groq, Mistral, Ollama, Custom). */
async function listedModels(credentials: ProviderCredentials): Promise<ModelProviderConfig[] | null> {
  const { provider, baseURL, apiKey } = credentials;
  const effectiveBase = baseURL ?? serverBaseURL(provider);
  if (!effectiveBase) return null;
  const headers: Record<string, string> = apiKey && apiKey !== "none" && apiKey !== "local" ? { Authorization: `Bearer ${apiKey}` } : {};
  const { status, body } = await getJSON(`${effectiveBase.replace(/\/+$/, "")}/models`, headers);
  if (isAuthOrBillingFailure(status, body)) {
    if (!credentials.byok) markServerProviderUnhealthy(provider);
    return null;
  }
  if (status !== 200 || !Array.isArray(body?.data)) return null;
  const info = PROVIDERS[provider];
  return (body.data as { id: string; active?: boolean }[])
    .filter(m => typeof m.id === "string" && m.active !== false && !NON_CHAT.test(m.id))
    // OpenAI lists many internal/fine-tune/dated snapshot ids; keep main chat models.
    .filter(m => provider !== "openai" || /^(gpt-|o\d|chatgpt-)/i.test(m.id))
    // Mistral lists every dated snapshot; the "-latest" aliases are the stable choices.
    .filter(m => provider !== "mistral" || m.id.endsWith("-latest"))
    .slice(0, 60)
    .map(m => ({
      modelProvider: provider,
      model: modelRef(provider, m.id),
      apiModel: m.id,
      label: m.id,
      description: provider === "ollama" ? "Runs locally on Ollama" : provider === "custom" ? "Custom endpoint model" : undefined,
      free: info.pricing !== "paid",
      discovered: true,
      maxTokens: info.maxTokens,
    }));
}

/** Anthropic GET /v1/models discovery. */
async function listedAnthropicModels(credentials: ProviderCredentials): Promise<ModelProviderConfig[]> {
  const client = new Anthropic({
    apiKey: credentials.apiKey,
    baseURL: credentials.baseURL || undefined,
  });
  const page = await client.models.list({ limit: 50 });
  return (page.data ?? [])
    .filter(m => typeof m.id === "string" && m.id.startsWith("claude"))
    .map(m => ({
      modelProvider: "claude" as const,
      model: m.id,
      apiModel: m.id,
      label: m.display_name || m.id,
      vision: true,
      reasoning: true,
      discovered: true,
      maxTokens: PROVIDERS.claude.maxTokens,
    }));
}

/** Google Gemini GET /v1beta/models discovery. */
async function listedGeminiModels(credentials: ProviderCredentials): Promise<ModelProviderConfig[] | null> {
  const base = (credentials.baseURL ?? "https://generativelanguage.googleapis.com").replace(/\/+$/, "");
  const { status, body } = await getJSON(`${base}/v1beta/models?pageSize=100`, {
    "x-goog-api-key": credentials.apiKey ?? "",
  });
  if (isAuthOrBillingFailure(status, body)) {
    if (!credentials.byok) markServerProviderUnhealthy("gemini");
    return null;
  }
  if (status !== 200 || !Array.isArray(body?.models)) return null;
  return (body.models as Array<{ name?: string; displayName?: string; supportedGenerationMethods?: string[]; inputTokenLimit?: number; outputTokenLimit?: number }>)
    .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
    .map(m => {
      const apiId = (m.name ?? "").replace(/^models\//, "");
      return { raw: m, apiId };
    })
    .filter(({ apiId }) => /^(gemini|gemma)/i.test(apiId) && !NON_CHAT.test(apiId))
    .slice(0, 80)
    .map(({ raw, apiId }) => ({
      modelProvider: "gemini" as const,
      model: apiId,
      apiModel: apiId,
      label: raw.displayName || apiId,
      contextK: raw.inputTokenLimit ? Math.round(raw.inputTokenLimit / 1000) : undefined,
      maxTokens: raw.outputTokenLimit ? Math.min(raw.outputTokenLimit, 65536) : PROVIDERS.gemini.maxTokens,
      free: /flash|hydrogen|gemma/i.test(apiId),
      vision: /gemini|gemma-4/i.test(apiId),
      discovered: true,
    }));
}

/** Current models for a provider beyond the built-in catalog (cached for an hour). */
export async function discoverModels(provider: ModelProvider, credentials?: ProviderCredentials): Promise<ModelProviderConfig[]> {
  const info = PROVIDERS[provider];
  if (!info.discovery) return [];
  const baseURL = credentials?.baseURL ?? serverBaseURL(provider) ?? "";

  // OpenRouter's free list is public, so check a server OpenRouter key separately.
  if (info.discovery === "openrouter-free" && credentials && !credentials.byok && baseURL) {
    try {
      await probeServerOpenRouterKey(baseURL, credentials);
    } catch {
      // Transient network errors shouldn't break listing public free models.
    }
  }

  // OpenRouter's list is public, so it doesn't depend on whose key is used.
  const cacheKey =
    info.discovery === "openrouter-free"
      ? `openrouter|${baseURL}`
      : credentials
        ? `${provider}|${keyTag(credentials)}|${baseURL}`
        : "";
  if (!cacheKey) return [];
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.models;
  try {
    let models: ModelProviderConfig[] | null;
    if (info.discovery === "openrouter-free") models = await openRouterFree(baseURL);
    else if (info.api === "anthropic") models = await listedAnthropicModels(credentials!);
    else if (info.api === "gemini") models = await listedGeminiModels(credentials!);
    else models = await listedModels(credentials!);
    if (models !== null) {
      cache.set(cacheKey, { at: Date.now(), models });
      return models;
    }
    return hit?.models ?? [];
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (credentials && !credentials.byok && typeof status === "number" && isAuthOrBillingFailure(status)) {
      markServerProviderUnhealthy(provider);
    }
    console.warn(`[discovery] ${provider}: ${error instanceof Error ? error.message : error}`);
    return hit?.models ?? [];
  }
}

export interface KeyCheck {
  ok: boolean;
  message: string;
  models?: ModelProviderConfig[];
}

/** Check a visitor's key with a free, read-only call, and list the models it unlocks. */
export async function verifyKey(credentials: ProviderCredentials): Promise<KeyCheck> {
  const { provider, apiKey, baseURL } = credentials;
  const label = PROVIDERS[provider].label;
  const rejected: KeyCheck = { ok: false, message: `${label} rejected this key. Check that it was copied completely.` };
  try {
    switch (PROVIDERS[provider].api) {
      case "anthropic": {
        const models = await listedAnthropicModels(credentials);
        return { ok: true, message: `${label} key works.`, models };
      }
      case "openai": {
        const client = new OpenAI({ apiKey, baseURL });
        const page = await client.models.list();
        const models: ModelProviderConfig[] = (page.data ?? [])
          .filter(m => typeof m.id === "string" && /^(gpt-|o\d|chatgpt-)/i.test(m.id) && !NON_CHAT.test(m.id))
          .slice(0, 50)
          .map(m => ({
            modelProvider: "openai",
            model: m.id,
            apiModel: m.id,
            label: m.id,
            vision: true,
            discovered: true,
            maxTokens: PROVIDERS.openai.maxTokens,
          }));
        return { ok: true, message: `${label} key works.`, models };
      }
      case "gemini": {
        const base = (baseURL ?? "https://generativelanguage.googleapis.com").replace(/\/+$/, "");
        const { status } = await getJSON(`${base}/v1beta/models?pageSize=1`, { "x-goog-api-key": apiKey ?? "" });
        if (status !== 200) return rejected;
        const models = await discoverModels("gemini", credentials);
        return { ok: true, message: "Google AI Studio key works.", models };
      }
      default: {
        if (provider === "openrouter") {
          const { status } = await getJSON(`${baseURL}/key`, { Authorization: `Bearer ${apiKey}` });
          if (status !== 200) return rejected;
          return { ok: true, message: "OpenRouter key works.", models: await discoverModels("openrouter", credentials) };
        }
        const headers: Record<string, string> = apiKey && apiKey !== "none" ? { Authorization: `Bearer ${apiKey}` } : {};
        const { status } = await getJSON(`${(baseURL ?? "").replace(/\/+$/, "")}/models`, headers);
        if (status === 401 || status === 403) return rejected;
        if (status !== 200) {
          return {
            ok: true,
            message: `Saved. ${label} didn't return a model list (HTTP ${status}); it will be verified on your first message.`,
          };
        }
        const models = await discoverModels(provider, credentials);
        return { ok: true, message: `${label} connected.`, models };
      }
    }
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (status === 401 || status === 403) return rejected;
    return { ok: false, message: `Couldn't reach ${label}: ${error instanceof Error ? error.message : "network error"}` };
  }
}
