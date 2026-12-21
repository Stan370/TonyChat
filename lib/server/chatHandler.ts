// Server-only: shared request handling for /api/chat and the legacy /api/chat/{provider} routes.
import { apiModelId, getModelConfig, resolveModel } from "@/lib/modelConfig";
import { MAX_SYSTEM_CHARS, MAX_TOTAL_TEXT_CHARS, normalizeChatMessages } from "@/lib/messageFormat";
import { PROVIDERS } from "@/lib/providers";
import type { ChatMessage, ChatRequestBody, ModelProvider, ModelProviderConfig } from "@/lib/types";
import { ChatError, openProviderStream, toChatError } from "@/lib/server/chatProviders";
import { discoverModels } from "@/lib/server/discovery";
import { credentialsFor, type ProviderCredentials } from "@/lib/server/providerAuth";
import { checkRateLimit, clientIp } from "@/lib/server/rateLimit";

const SERVER_KEY_RPM_LIMIT = Number(process.env.SERVER_RATE_LIMIT_PER_HOUR || 25);
const BYOK_PROXY_LIMIT_PER_HOUR = 180;
const HOUR_MS = 60 * 60 * 1000;

function jsonError(message: string, status: number, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify({ message, ...extra }), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

/**
 * Requests paid for by the server's keys may only use built-in models, free
 * OpenRouter models or models the provider lists for that key. Visitors using
 * their own key may pick any valid model id.
 */
async function isModelAllowed(config: ModelProviderConfig, credentials: ProviderCredentials): Promise<boolean> {
  if (getModelConfig(config.model)) return true;
  const id = apiModelId(config);
  if (!/^[\w.\-/:@+]{1,160}$/.test(id)) return false;
  if (credentials.byok) return true;
  if (config.modelProvider === "openrouter") return id === "openrouter/free" || id.endsWith(":free");
  if (config.modelProvider === "ollama") return true;
  const discovered = await discoverModels(config.modelProvider, credentials);
  return discovered.some(m => m.model === config.model);
}

export async function handleChat(request: Request, providerHint?: ModelProvider): Promise<Response> {
  let body: ChatRequestBody;
  try {
    body = await request.json();
  } catch {
    return jsonError("Request body must be JSON.", 400);
  }

  const resolved = resolveModel(body.model, providerHint);
  if (!resolved) return jsonError(`Unknown model "${body.model}".`, 400);
  const { config, migratedFrom } = resolved;

  const rawMessages: ChatMessage[] = Array.isArray(body.messages)
    ? body.messages
    : typeof body.message === "string"
      ? [{ role: "user", content: body.message }]
      : [];

  const messages = normalizeChatMessages(rawMessages);
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return jsonError("The conversation must end with a user message.", 400);
  }
  const totalChars = messages.reduce((n, m) => n + m.text.length, 0);
  if (totalChars > MAX_TOTAL_TEXT_CHARS) return jsonError("The conversation is too long. Start a new chat.", 413);
  const systemPrompt = typeof body.systemPrompt === "string" ? body.systemPrompt.slice(0, MAX_SYSTEM_CHARS) : undefined;
  const temperature =
    typeof body.temperature === "number" && Number.isFinite(body.temperature) && body.temperature >= 0 && body.temperature <= 2
      ? body.temperature
      : undefined;

  const provider = config.modelProvider;
  const credentials = credentialsFor(provider, request.headers);
  if (!credentials) {
    const info = PROVIDERS[provider];
    const fix =
      provider === "custom"
        ? "Configure a valid HTTPS endpoint URL in Settings (or use Browser Direct mode for localhost endpoints)."
        : `Add your own ${info.pricing === "paid" ? "" : "free "}${info.label} key in Settings.`;
    return jsonError(`${info.label} isn't configured yet. ${fix}`, 503, { provider, needsKey: true });
  }

  // Per-IP rate limiting (stricter for server-sponsored keys, generous guard for BYOK proxy).
  const ip = clientIp(request);
  const rl = checkRateLimit(
    credentials.byok ? `chat:byok:${ip}` : `chat:server:${ip}`,
    credentials.byok ? BYOK_PROXY_LIMIT_PER_HOUR : SERVER_KEY_RPM_LIMIT,
    HOUR_MS,
  );
  if (!rl.allowed) {
    const hint = credentials.byok
      ? "Too many proxy requests from this IP. Try enabling Direct Mode in Settings or wait a moment."
      : "Server trial rate limit reached. Add your own free API key in Settings for unlimited use.";
    return jsonError(hint, 429, { provider }, { "Retry-After": String(rl.retryAfterSeconds) });
  }

  if (!(await isModelAllowed(config, credentials))) {
    return jsonError(
      `Model "${config.model}" isn't available on this server. Pick another model, or use your own ${PROVIDERS[provider].label} key.`,
      400,
    );
  }

  let textStream: AsyncIterable<string>;
  try {
    textStream = await openProviderStream({ config, systemPrompt, messages, temperature, signal: request.signal }, credentials);
  } catch (error) {
    const chatError = toChatError(error, config.modelProvider, config.model, credentials.byok);
    console.error(`[chat] ${config.model}:`, error);
    return jsonError(chatError.message, chatError.status, {
      provider: config.modelProvider,
      needsKey: chatError.status === 401 || chatError.status === 503,
      ...(!credentials.byok && chatError.status === 503 ? { serverKeyUnavailable: true } : {}),
    });
  }

  const headers: Record<string, string> = {
    "X-Model": config.model,
    "X-Model-Provider": config.modelProvider,
    "Cache-Control": "no-cache, no-store",
  };
  if (migratedFrom) headers["X-Model-Migrated-From"] = migratedFrom;

  // Legacy clients sent `message` and expected the full reply as a JSON string.
  const legacyClient = typeof body.message === "string" && !Array.isArray(body.messages);
  if (legacyClient) {
    try {
      let text = "";
      for await (const chunk of textStream) text += chunk;
      return new Response(JSON.stringify(text), {
        headers: { ...headers, "Content-Type": "application/json" },
      });
    } catch (error) {
      const chatError = toChatError(error, config.modelProvider, config.model, credentials.byok);
      return jsonError(chatError.message, chatError.status, { provider: config.modelProvider });
    }
  }

  const encoder = new TextEncoder();
  const iterator = textStream[Symbol.asyncIterator]();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await iterator.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (error) {
        const message =
          error instanceof ChatError ? error.message : toChatError(error, config.modelProvider, config.model, credentials.byok).message;
        console.error(`[chat] stream ${config.model}:`, error);
        controller.enqueue(encoder.encode(`\n\n[Error: ${message}]`));
        controller.close();
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });

  return new Response(stream, {
    headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
  });
}
