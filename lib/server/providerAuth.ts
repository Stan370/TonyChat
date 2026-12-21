// Server-only: which API key and endpoint to use for a provider on this request.
import { MODEL_PROVIDERS, PROVIDERS, type ModelProvider } from "@/lib/providers";
import type { ProviderAvailability } from "@/lib/types";

/** Request headers a browser uses to send its own ("bring your own") key or custom URL. */
export const KEY_HEADER = "x-provider-key";
export const REGION_HEADER = "x-provider-region";
export const BASE_URL_HEADER = "x-provider-base-url";

export interface ProviderCredentials {
  provider: ModelProvider;
  apiKey?: string;
  baseURL?: string;
  /** True when the credentials came from the visitor rather than the server environment. */
  byok: boolean;
}

// Track server-side keys that returned 401/403 so we stop advertising broken keys as "Ready".
const UNHEALTHY_TTL_MS = 10 * 60 * 1000;
const unhealthyServerProviders = new Map<ModelProvider, number>();

export function markServerProviderUnhealthy(provider: ModelProvider) {
  unhealthyServerProviders.set(provider, Date.now());
}

export function isServerProviderUnhealthy(provider: ModelProvider, now = Date.now()): boolean {
  const ts = unhealthyServerProviders.get(provider);
  if (!ts) return false;
  if (now - ts > UNHEALTHY_TTL_MS) {
    unhealthyServerProviders.delete(provider);
    return false;
  }
  return true;
}

export function _resetServerHealth() {
  unhealthyServerProviders.clear();
}

function env(name: string | undefined): string | undefined {
  if (!name) return undefined;
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
}

export function serverKey(provider: ModelProvider): string | undefined {
  for (const name of PROVIDERS[provider].envKeys) {
    const value = env(name);
    if (value) return value;
  }
  return undefined;
}

/** Base URL from the server environment, falling back to the provider default. */
export function serverBaseURL(provider: ModelProvider): string | undefined {
  if (provider === "openai") return env("OPENAI_PROXY_URL") ?? env("OPENAI_BASE_URL") ?? PROVIDERS.openai.baseURL;
  return env(PROVIDERS[provider].envBaseUrl) ?? PROVIDERS[provider].baseURL;
}

/** Keyless providers (Ollama) only count as configured on the server when OLLAMA_BASE_URL is set. */
function keylessConfigured(provider: ModelProvider): boolean {
  return Boolean(PROVIDERS[provider].keyless && env(PROVIDERS[provider].envBaseUrl));
}

/** Providers usable with the server's own configuration (no visitor key). */
export function getServerAvailability(): ProviderAvailability {
  return Object.fromEntries(
    MODEL_PROVIDERS.map(p => [
      p,
      !isServerProviderUnhealthy(p) && (Boolean(serverKey(p)) || keylessConfigured(p)),
    ]),
  ) as ProviderAvailability;
}

function cleanKey(value: string | null): string | undefined {
  const key = value?.trim();
  // API keys are short printable tokens; anything else is rejected outright.
  if (!key || key.length > 512 || !/^[\x21-\x7e]+$/.test(key)) return undefined;
  return key;
}

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^0\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^\[?::1\]?$/,
  /^\[?fc/i,
  /^\[?fd/i,
  /^\[?fe80/i,
  /\.local$/i,
  /\.internal$/i,
  /\.localhost$/i,
  /^metadata\.google\.internal$/i,
];

/**
 * Validate a visitor-supplied custom proxy Base URL before the server fetches it.
 * Blocks SSRF targets (non-HTTPS, credentials in URL, loopback, private LAN, cloud metadata).
 */
export function validateSafeProxyBaseURL(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed || trimmed.length > 300) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "https:") return undefined;
  if (parsed.username || parsed.password) return undefined;
  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes(".")) return undefined;
  if (PRIVATE_IP_PATTERNS.some(re => re.test(host))) return undefined;
  return parsed.toString().replace(/\/+$/, "");
}

/**
 * Credentials for a request: the visitor's own key (and optional allowlisted region or
 * validated custom HTTPS URL) when the browser sent one, otherwise the server's key.
 */
export function credentialsFor(provider: ModelProvider, headers?: Headers): ProviderCredentials | undefined {
  const info = PROVIDERS[provider];
  const userKey = info.byok ? cleanKey(headers?.get(KEY_HEADER) ?? null) : undefined;
  const rawCustomUrl = info.customBaseUrl ? headers?.get(BASE_URL_HEADER) : null;
  const safeCustomUrl = rawCustomUrl ? validateSafeProxyBaseURL(rawCustomUrl) : undefined;

  if (provider === "custom") {
    if (!safeCustomUrl) return undefined;
    return { provider, apiKey: userKey || "none", baseURL: safeCustomUrl, byok: true };
  }

  if (userKey) {
    const region = headers?.get(REGION_HEADER) ?? "";
    const regionURL = info.regions?.[region]?.baseURL;
    return { provider, apiKey: userKey, baseURL: regionURL ?? serverBaseURL(provider), byok: true };
  }

  if (isServerProviderUnhealthy(provider)) return undefined;
  const key = serverKey(provider);
  if (key) return { provider, apiKey: key, baseURL: serverBaseURL(provider), byok: false };
  if (keylessConfigured(provider)) return { provider, apiKey: "local", baseURL: serverBaseURL(provider), byok: false };
  return undefined;
}

/** Short, non-reversible tag for cache keys (keys are never stored or logged). */
export function keyTag(credentials: ProviderCredentials): string {
  if (!credentials.byok) return "server";
  let hash = 2166136261;
  for (const char of `${credentials.apiKey ?? ""}|${credentials.baseURL ?? ""}`) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }
  return `user-${(hash >>> 0).toString(36)}`;
}
