import { describe, expect, it, vi } from "vitest";
import { collectArtifacts } from "@/lib/artifacts";
import { normalizeChatMessages, toAnthropicMessages, toGeminiContents, toOpenAIMessages } from "@/lib/messageFormat";
import { toChatError } from "@/lib/server/chatProviders";
import { _resetDiscoveryCache, discoverModels } from "@/lib/server/discovery";
import {
  _resetServerHealth,
  credentialsFor,
  getServerAvailability,
  markServerProviderUnhealthy,
  serverBaseURL,
  validateSafeProxyBaseURL,
} from "@/lib/server/providerAuth";
import { _resetRateLimits, checkRateLimit } from "@/lib/server/rateLimit";
import { splitThinking, stripThinking } from "@/lib/thinking";

describe("SSRF guard (validateSafeProxyBaseURL)", () => {
  it("allows valid public HTTPS endpoints", () => {
    expect(validateSafeProxyBaseURL("https://api.together.xyz/v1/")).toBe("https://api.together.xyz/v1");
    expect(validateSafeProxyBaseURL("https://api.deepseek.com/v1")).toBe("https://api.deepseek.com/v1");
  });

  it("blocks HTTP, localhost, private LAN, and cloud metadata IPs", () => {
    expect(validateSafeProxyBaseURL("http://api.example.com/v1")).toBeUndefined();
    expect(validateSafeProxyBaseURL("https://localhost:11434/v1")).toBeUndefined();
    expect(validateSafeProxyBaseURL("https://127.0.0.1/v1")).toBeUndefined();
    expect(validateSafeProxyBaseURL("https://169.254.169.254/latest/meta-data")).toBeUndefined();
    expect(validateSafeProxyBaseURL("https://10.0.0.5/v1")).toBeUndefined();
    expect(validateSafeProxyBaseURL("https://192.168.1.1/v1")).toBeUndefined();
    expect(validateSafeProxyBaseURL("https://172.16.0.10/v1")).toBeUndefined();
    expect(validateSafeProxyBaseURL("https://metadata.google.internal/v1")).toBeUndefined();
    expect(validateSafeProxyBaseURL("https://user:pass@api.example.com/v1")).toBeUndefined();
  });
});

describe("server health circuit breaker", () => {
  it("stops advertising a server key once marked unhealthy", () => {
    _resetServerHealth();
    const prev = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "sk-test-invalid";
    try {
      expect(getServerAvailability().openai).toBe(true);
      markServerProviderUnhealthy("openai");
      expect(getServerAvailability().openai).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prev;
      _resetServerHealth();
    }
  });

  it("defaults serverBaseURL('openai') to OpenAI API and marks invalid server keys unhealthy on discovery", async () => {
    _resetServerHealth();
    _resetDiscoveryCache();
    const prevKey = process.env.OPENAI_API_KEY;
    const prevBase = process.env.OPENAI_BASE_URL;
    const prevProxy = process.env.OPENAI_PROXY_URL;
    process.env.OPENAI_API_KEY = "sk-test-revoked";
    delete process.env.OPENAI_BASE_URL;
    delete process.env.OPENAI_PROXY_URL;

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Incorrect API key provided" } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );

    try {
      expect(serverBaseURL("openai")).toBe("https://api.openai.com/v1");
      const creds = credentialsFor("openai");
      expect(creds?.baseURL).toBe("https://api.openai.com/v1");
      expect(creds?.byok).toBe(false);

      const models = await discoverModels("openai", creds);
      expect(models).toEqual([]);
      expect(getServerAvailability().openai).toBe(false);
    } finally {
      fetchSpy.mockRestore();
      if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prevKey;
      if (prevBase !== undefined) process.env.OPENAI_BASE_URL = prevBase;
      if (prevProxy !== undefined) process.env.OPENAI_PROXY_URL = prevProxy;
      _resetServerHealth();
      _resetDiscoveryCache();
    }
  });

  it("does not mark server provider unhealthy when a visitor's BYOK key fails discovery", async () => {
    _resetServerHealth();
    _resetDiscoveryCache();
    const prevKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "sk-server-valid";

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Invalid key" } }), { status: 401 }),
    );

    try {
      const byokCreds = { provider: "openai" as const, apiKey: "sk-bad-user", baseURL: "https://api.openai.com/v1", byok: true };
      await discoverModels("openai", byokCreds);
      expect(getServerAvailability().openai).toBe(true);
    } finally {
      fetchSpy.mockRestore();
      if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prevKey;
      _resetServerHealth();
      _resetDiscoveryCache();
    }
  });

  it("marks server provider unhealthy when chat fails with insufficient_quota or 402", () => {
    _resetServerHealth();
    const prevKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "sk-server-no-credit";
    try {
      expect(getServerAvailability().openai).toBe(true);
      const err = Object.assign(new Error("You exceeded your current quota, please check your plan and billing details."), { status: 429 });
      const chatErr = toChatError(err, "openai", "gpt-6.2-sol", false);
      expect(chatErr.status).toBe(503);
      expect(getServerAvailability().openai).toBe(false);
    } finally {
      if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prevKey;
      _resetServerHealth();
    }
  });
});

describe("rate limiter", () => {
  it("enforces sliding-window request limits and resets after window expires", () => {
    _resetRateLimits();
    const t0 = 1_000_000;
    expect(checkRateLimit("ip:1", 2, 10_000, t0).allowed).toBe(true);
    expect(checkRateLimit("ip:1", 2, 10_000, t0 + 1000).allowed).toBe(true);
    const blocked = checkRateLimit("ip:1", 2, 10_000, t0 + 2000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    // After the window passes, requests are allowed again.
    expect(checkRateLimit("ip:1", 2, 10_000, t0 + 11_000).allowed).toBe(true);
  });
});

describe("artifacts & thinking parsers", () => {
  it("extracts HTML and SVG artifacts with titles", () => {
    const msgs = [
      {
        role: "assistant",
        content:
          "<think>Planning game</think>\n\nHere is your game:\n```html\n<!doctype html><html><head><title>Neon Pong</title></head><body><canvas></canvas></body></html>\n```",
      },
    ];
    const arts = collectArtifacts(msgs);
    expect(arts).toHaveLength(1);
    expect(arts[0].title).toBe("Neon Pong");
    expect(arts[0].complete).toBe(true);
  });

  it("splits and strips thinking traces cleanly", () => {
    const res = splitThinking("<think>step 1\nstep 2</think>\n\nFinal answer");
    expect(res.thinking).toBe("step 1\nstep 2");
    expect(res.answer).toBe("Final answer");
    expect(res.thinkingDone).toBe(true);
    expect(stripThinking("<think>secret</think>Visible")).toBe("Visible");
  });
});

describe("multimodal message formatting", () => {
  const samplePng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

  it("preserves image attachments across OpenAI, Anthropic, and Gemini payloads", () => {
    const normalized = normalizeChatMessages([
      {
        role: "user",
        content: "What is in this screenshot?",
        attachments: [
          { name: "shot.png", kind: "image", mimeType: "image/png", content: samplePng },
          { name: "notes.txt", kind: "text", content: "hello world" },
        ],
      },
    ]);
    expect(normalized).toHaveLength(1);
    expect(normalized[0].images).toHaveLength(1);
    expect(normalized[0].text).toContain("Attached file: notes.txt");

    const openai = toOpenAIMessages(normalized, "Be helpful");
    expect(openai[0]).toEqual({ role: "system", content: "Be helpful" });
    expect(Array.isArray(openai[1].content)).toBe(true);

    const anthropic = toAnthropicMessages(normalized);
    expect(Array.isArray(anthropic[0].content)).toBe(true);

    const gemini = toGeminiContents(normalized);
    expect(gemini[0].parts).toHaveLength(2);
    expect("inlineData" in gemini[0].parts[0]).toBe(true);
  });
});
