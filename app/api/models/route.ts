import { MODEL_PROVIDERS, PROVIDERS, isModelProvider } from "@/lib/providers";
import { discoverModels, verifyKey } from "@/lib/server/discovery";
import { credentialsFor, getServerAvailability } from "@/lib/server/providerAuth";
import { checkRateLimit, clientIp } from "@/lib/server/rateLimit";

export const runtime = "edge";
export const dynamic = "force-dynamic";

/**
 * GET /api/models
 * { providers: which providers work with the server's own keys,
 *   models: models discovered at runtime (OpenRouter's free list, plus
 *           models for server-configured providers) }
 */
export async function GET() {
  const lists = await Promise.all(
    MODEL_PROVIDERS.filter(p => PROVIDERS[p].discovery).map(provider => {
      const credentials = credentialsFor(provider);
      // OpenRouter's free list is public, so show it even before a key is added.
      if (!credentials && provider !== "openrouter") return [];
      return discoverModels(provider, credentials);
    }),
  );
  // Compute server availability AFTER probing so broken/rejected server keys are excluded.
  const providers = getServerAvailability();
  return Response.json(
    { providers, models: lists.flat() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * POST /api/models  { provider }  with the visitor's key in X-Provider-Key
 * (and optional X-Provider-Region / X-Provider-Base-Url). Verifies the key
 * with a free read-only call and returns the models it unlocks. Never stored.
 */
export async function POST(request: Request) {
  const ip = clientIp(request);
  const rl = checkRateLimit(`models:verify:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { ok: false, message: "Too many verification attempts. Please wait a minute." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds), "Cache-Control": "no-store" } },
    );
  }

  const body = await request.json().catch(() => null);
  const provider = body?.provider;
  if (!isModelProvider(provider) || !PROVIDERS[provider].byok) {
    return Response.json({ ok: false, message: "Unknown provider." }, { status: 400 });
  }
  const credentials = credentialsFor(provider, request.headers);
  if (!credentials?.byok) {
    const msg =
      provider === "custom"
        ? "Enter a valid public HTTPS Base URL (or use Direct Mode in your browser for localhost endpoints)."
        : "Paste a key first.";
    return Response.json({ ok: false, message: msg }, { status: 400 });
  }
  const result = await verifyKey(credentials);
  return Response.json(result, { status: result.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
