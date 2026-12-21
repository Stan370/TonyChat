// OpenRouter OAuth 2.0 PKCE (RFC 7636) client helpers.
// Zero client secret, zero backend involvement: the browser generates the PKCE
// pair, redirects to openrouter.ai/auth, and exchanges the authorization code
// directly with openrouter.ai/api/v1/auth/keys for a user-capped, revocable key.

const OAUTH_STATE_KEY = "tonychat.oauth.openrouter";
const DRAFT_STATE_KEY = "tonychat.oauth.pendingDraft";
const STATE_TTL_MS = 15 * 60 * 1000;

export const OPENROUTER_AUTH_ENDPOINT = "https://openrouter.ai/auth";
export const OPENROUTER_EXCHANGE_ENDPOINT = "https://openrouter.ai/api/v1/auth/keys";
export const OPENROUTER_KEYS_MANAGE_URL = "https://openrouter.ai/settings/keys";

const UNRESERVED = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";

export interface OpenRouterOAuthPendingState {
  verifier: string;
  returnTo: string;
  pendingModel?: string;
  createdAt: number;
}

export interface PendingDraft {
  agentId?: string;
  prompt?: string;
}

/** Generate a cryptographically random RFC 7636 code_verifier (64 chars). */
export function generateCodeVerifier(length = 64): string {
  const safeLen = Math.min(128, Math.max(43, length));
  const bytes = new Uint8Array(safeLen);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < safeLen; i++) {
    out += UNRESERVED[bytes[i] % UNRESERVED.length];
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Compute RFC 7636 S256 code_challenge = BASE64URL(SHA256(ASCII(code_verifier))). */
export async function computeCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return bytesToBase64Url(new Uint8Array(digest));
}

/** Construct the OpenRouter OAuth PKCE authorization URL. */
export function buildOpenRouterAuthUrl(callbackUrl: string, codeChallenge: string): string {
  const params = new URLSearchParams({
    callback_url: callbackUrl,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  return `${OPENROUTER_AUTH_ENDPOINT}?${params.toString()}`;
}

/** Save an optional composer draft across the OAuth redirect (cleared on read). */
export function savePendingOAuthDraft(draft: PendingDraft) {
  if (typeof window === "undefined") return;
  try {
    if (draft.prompt?.trim() || draft.agentId) {
      window.sessionStorage.setItem(DRAFT_STATE_KEY, JSON.stringify(draft));
    }
  } catch {
    // ignore storage errors
  }
}

export function takePendingOAuthDraft(): PendingDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(DRAFT_STATE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(DRAFT_STATE_KEY);
    return JSON.parse(raw) as PendingDraft;
  } catch {
    return null;
  }
}

/**
 * Start the OpenRouter OAuth PKCE redirect in the browser.
 * Stores the code_verifier in sessionStorage so it never leaves the user's browser tab.
 */
export async function startOpenRouterOAuth(options?: {
  returnTo?: string;
  pendingModel?: string;
  draft?: PendingDraft;
}): Promise<void> {
  if (typeof window === "undefined") return;
  const verifier = generateCodeVerifier(64);
  const challenge = await computeCodeChallenge(verifier);
  const returnTo = options?.returnTo && options.returnTo.startsWith("/") ? options.returnTo : "/";
  const state: OpenRouterOAuthPendingState = {
    verifier,
    returnTo,
    pendingModel: options?.pendingModel,
    createdAt: Date.now(),
  };
  window.sessionStorage.setItem(OAUTH_STATE_KEY, JSON.stringify(state));
  if (options?.draft) savePendingOAuthDraft(options.draft);

  const callbackUrl = `${window.location.origin}/auth/openrouter`;
  const authUrl = buildOpenRouterAuthUrl(callbackUrl, challenge);
  window.location.assign(authUrl);
}

/**
 * Exchange the OpenRouter OAuth authorization `code` directly from the browser
 * for a scoped, user-revocable OpenRouter API key.
 */
export async function exchangeOpenRouterCode(
  code: string,
): Promise<{ key: string; returnTo: string; pendingModel?: string }> {
  if (typeof window === "undefined") {
    throw new Error("OAuth exchange must run in the browser.");
  }
  const raw = window.sessionStorage.getItem(OAUTH_STATE_KEY);
  window.sessionStorage.removeItem(OAUTH_STATE_KEY);

  if (!raw) {
    throw new Error("OAuth session expired or was opened in a different tab. Please try connecting again.");
  }

  let state: OpenRouterOAuthPendingState;
  try {
    state = JSON.parse(raw) as OpenRouterOAuthPendingState;
  } catch {
    throw new Error("Invalid OAuth session state. Please try connecting again.");
  }

  if (!state.verifier || Date.now() - state.createdAt > STATE_TTL_MS) {
    throw new Error("OAuth session timed out. Please try connecting again.");
  }

  const res = await fetch(OPENROUTER_EXCHANGE_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code,
      code_verifier: state.verifier,
      code_challenge_method: "S256",
    }),
  });

  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.key || typeof body.key !== "string") {
    const detail = body?.error?.message || body?.message || `HTTP ${res.status}`;
    throw new Error(`OpenRouter did not complete authorization (${detail}).`);
  }

  return {
    key: body.key,
    returnTo: state.returnTo && state.returnTo.startsWith("/") ? state.returnTo : "/",
    pendingModel: state.pendingModel,
  };
}
