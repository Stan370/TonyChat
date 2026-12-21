import { describe, expect, it } from "vitest";
import { collectArtifacts } from "@/lib/artifacts";
import { normalizeChatMessages, toAnthropicMessages, toGeminiContents, toOpenAIMessages } from "@/lib/messageFormat";
import { _resetServerHealth, getServerAvailability, markServerProviderUnhealthy, validateSafeProxyBaseURL } from "@/lib/server/providerAuth";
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
