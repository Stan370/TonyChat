import { describe, expect, it } from "vitest";
import { buildOpenRouterAuthUrl, computeCodeChallenge, generateCodeVerifier, OPENROUTER_AUTH_ENDPOINT } from "@/lib/openrouterOAuth";

describe("OpenRouter OAuth 2.0 PKCE (RFC 7636)", () => {
  it("generates RFC 7636 compliant code verifiers of valid length and charset", () => {
    const v1 = generateCodeVerifier(64);
    const v2 = generateCodeVerifier(64);
    expect(v1).toHaveLength(64);
    expect(v1).toMatch(/^[A-Za-z0-9\-._~]{43,128}$/);
    expect(v1).not.toBe(v2);

    // Clamps out-of-range lengths to RFC 7636 bounds [43, 128]
    expect(generateCodeVerifier(10)).toHaveLength(43);
    expect(generateCodeVerifier(200)).toHaveLength(128);
  });

  it("matches the official RFC 7636 Appendix B S256 test vector", async () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const expected = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
    expect(await computeCodeChallenge(verifier)).toBe(expected);
  });

  it("builds a properly encoded OpenRouter authorization URL", () => {
    const url = buildOpenRouterAuthUrl("https://tony-chat-nine.vercel.app/auth/openrouter", "abc_123-XYZ");
    expect(url.startsWith(`${OPENROUTER_AUTH_ENDPOINT}?`)).toBe(true);
    const parsed = new URL(url);
    expect(parsed.searchParams.get("callback_url")).toBe("https://tony-chat-nine.vercel.app/auth/openrouter");
    expect(parsed.searchParams.get("code_challenge")).toBe("abc_123-XYZ");
    expect(parsed.searchParams.get("code_challenge_method")).toBe("S256");
  });
});
