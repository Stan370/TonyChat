import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BUILTIN_AGENTS, COMMUNITY_AGENTS } from "@/lib/agents";
import {
  collectArtifacts,
  findUndoTarget,
  formatArtifactFixPrompt,
  injectPreviewErrorBridge,
  PREVIEW_ERROR_MESSAGE_TYPE,
} from "@/lib/artifacts";
import { buildArtifactShareUrl, decodeSharedArtifact, encodeSharedArtifact } from "@/lib/artifactShare";
import {
  buildCommunityAgentEntry,
  buildCommunityUseCaseEntry,
  buildGitHubIssueSubmissionUrl,
  parseCommunityAgents,
  parseCommunityUseCases,
} from "@/lib/community";
import { allModelConfigs, getFallbackModelSuggestions, isRetryableModelError } from "@/lib/modelConfig";
import { MODEL_PROVIDERS, PROVIDERS } from "@/lib/providers";
import type { ModelProvider, ModelProviderConfig, ProviderAvailability } from "@/lib/types";
import { COMMUNITY_USE_CASES, getPlayableDemosForAgent, getUseCase, getUseCasesFor, USE_CASES } from "@/lib/usecases";

const emptyAvailability = (): ProviderAvailability =>
  Object.fromEntries(MODEL_PROVIDERS.map(p => [p, false])) as ProviderAvailability;

describe("Live Artifact workbench helpers", () => {
  it("injects a single-line runtime error bridge without shifting line numbers", () => {
    const html = [
      "<!doctype html>",
      "<html>",
      "<head><title>Demo</title></head>",
      "<body><script>",
      "throw new Error('boom');",
      "</script></body>",
      "</html>",
    ].join("\n");

    const bridged = injectPreviewErrorBridge(html, "chan-1");
    expect(bridged).toContain(PREVIEW_ERROR_MESSAGE_TYPE);
    expect(bridged).toContain('"chan-1"');
    // Line count stays identical so script error line numbers stay accurate.
    expect(bridged.split("\n").length).toBe(html.split("\n").length);
    expect(bridged.indexOf("<script>")).toBeGreaterThan(bridged.indexOf("<head>"));
  });

  it("handles HTML fragments without a <head> tag", () => {
    const fragment = "<div>Hello</div><script>bad()</script>";
    const bridged = injectPreviewErrorBridge(fragment, "frag");
    expect(bridged.startsWith("<script>")).toBe(true);
    expect(bridged).toContain(fragment);
  });

  it("formats runtime errors into a clear agent fix prompt", () => {
    const prompt = formatArtifactFixPrompt(
      { title: "Neon Snake", version: 2, kind: "html" },
      [
        { kind: "error", message: "ReferenceError: speed is not defined", line: 42, col: 9 },
        { kind: "unhandledrejection", message: "Failed to parse JSON" },
      ],
    );
    expect(prompt).toContain('"Neon Snake" (v2)');
    expect(prompt).toContain("line 42:9");
    expect(prompt).toContain("ReferenceError: speed is not defined");
    expect(prompt).toContain("Unhandled promise rejection");
    expect(prompt).toContain("complete, working single-file HTML");
  });

  it("picks the most recent distinct complete version for one-click Undo", () => {
    const msgs = [
      { role: "assistant", content: "```html\n<!doctype html><title>App</title><body>v1</body>\n```" },
      { role: "assistant", content: "```html\n<!doctype html><title>App</title><body>v2 broken</body>\n```" },
      { role: "assistant", content: "```html\n<!doctype html><title>App</title><body>v2 broken</body>\n```" },
    ];
    const arts = collectArtifacts(msgs);
    expect(arts).toHaveLength(3);
    // Undoing from v3 (identical to v2) skips duplicate v2 and targets v1.
    const undo = findUndoTarget(arts, arts[2].key);
    expect(undo?.version).toBe(1);
    expect(findUndoTarget(arts, arts[0].key)).toBeUndefined();
  });
});

describe("Compressed Artifact URL sharing", () => {
  it("compresses and roundtrips HTML artifacts via URL hash", async () => {
    const code = `<!doctype html><html><head><title>Sales Widget</title></head><body>${"<p>Repeated interactive chart row data</p>".repeat(40)}</body></html>`;
    const encoded = await encodeSharedArtifact({
      title: "Sales Widget",
      kind: "html",
      code,
      agentId: "web-builder",
      author: "@tester",
    });

    expect(encoded.compressed).toBe(true);
    expect(encoded.encoded.startsWith("z.")).toBe(true);
    expect(encoded.encoded.length).toBeLessThan(code.length);
    expect(encoded.tooLarge).toBe(false);

    const { url } = await buildArtifactShareUrl(
      { title: "Sales Widget", kind: "html", code, agentId: "web-builder" },
      "https://tony-chat-nine.vercel.app/",
    );
    expect(url.startsWith("https://tony-chat-nine.vercel.app/artifact#a=z.")).toBe(true);

    const hash = url.slice(url.indexOf("#"));
    const decoded = await decodeSharedArtifact(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.title).toBe("Sales Widget");
    expect(decoded?.kind).toBe("html");
    expect(decoded?.code).toBe(code);
    expect(decoded?.agentId).toBe("web-builder");
  });

  it("handles large payloads (>80KB) without stream backpressure deadlocks", async () => {
    const largeCode = `<!doctype html><html><head><title>Big App</title></head><body>${"<section class='row'><span>Item 12345</span><b>$99.00</b></section>\n".repeat(1400)}</body></html>`;
    expect(largeCode.length).toBeGreaterThan(80_000);
    const encoded = await encodeSharedArtifact({ title: "Big App", kind: "html", code: largeCode });
    expect(encoded.compressed).toBe(true);
    expect(encoded.tooLarge).toBe(false);
    const decoded = await decodeSharedArtifact(`#a=${encoded.encoded}`);
    expect(decoded?.code).toBe(largeCode);
  });

  it("decodes uncompressed u. payloads and rejects corrupted inputs", async () => {
    const payload = { v: 1, title: "Logo", kind: "svg", code: "<svg><circle r='5'/></svg>" };
    const b64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const decoded = await decodeSharedArtifact(`#a=u.${b64}`);
    expect(decoded?.kind).toBe("svg");
    expect(decoded?.code).toBe("<svg><circle r='5'/></svg>");

    expect(await decodeSharedArtifact("")).toBeNull();
    expect(await decodeSharedArtifact("#a=z.not-valid-deflate")).toBeNull();
    expect(await decodeSharedArtifact(`#a=u.${Buffer.from('{"v":2}', "utf8").toString("base64url")}`)).toBeNull();
  });
});

describe("429 rate-limit detection & fallback model suggestions", () => {
  it("classifies 429, timeouts, and upstream capacity errors as retryable", () => {
    expect(isRetryableModelError("Too many requests", 429)).toBe(true);
    expect(isRetryableModelError("OpenRouter's free-tier rate limit was reached.")).toBe(true);
    expect(isRetryableModelError("Request timed out upstream")).toBe(true);
    expect(isRetryableModelError("Provider temporarily overloaded", 503)).toBe(true);
    expect(isRetryableModelError("Invalid API key provided", 401)).toBe(false);
  });

  it("prioritizes ready free models on other providers when a free provider hits 429", () => {
    const avail = { ...emptyAvailability(), openrouter: true, gemini: true, groq: true };
    const result = getFallbackModelSuggestions("openrouter:openrouter/free", {
      models: allModelConfigs,
      availability: avail,
      userAvailability: avail,
    });
    expect(result.models.length).toBe(3);
    expect(result.models[0].modelProvider).toBe("gemini");
    expect(result.models[0].free).toBe(true);
    expect(result.models[1].modelProvider).toBe("groq");
    expect(result.models[1].free).toBe(true);
    expect(result.models.some(m => m.model === "openrouter:openrouter/free")).toBe(false);
  });

  it("suggests same-provider free alternatives and quick-connect backups when only one provider is ready", () => {
    const avail = { ...emptyAvailability(), openrouter: true };
    const discovered: ModelProviderConfig[] = [
      ...allModelConfigs,
      {
        modelProvider: "openrouter",
        model: "openrouter:qwen/qwen3-coder:free",
        apiModel: "qwen/qwen3-coder:free",
        label: "Qwen3 Coder",
        free: true,
        discovered: true,
      },
    ];
    const result = getFallbackModelSuggestions("openrouter:openrouter/free", {
      models: discovered,
      availability: avail,
      userAvailability: avail,
    });
    expect(result.models[0]?.model).toBe("openrouter:qwen/qwen3-coder:free");
    expect(result.connectProviders).toEqual(["gemini", "groq"]);
  });
});

describe("Practical Playable Artifacts & provider transparency", () => {
  it("keeps Interactive Gallery 100% playable with valid HTML demos and 16:10 covers", () => {
    expect(USE_CASES.length).toBeGreaterThanOrEqual(12);
    for (const item of USE_CASES) {
      expect(item.demo).toBeDefined();
      const htmlPath = path.join(process.cwd(), "public", item.demo!.src.replace(/^\//, ""));
      const coverPath = path.join(process.cwd(), "public", item.demo!.cover.replace(/^\//, ""));
      expect(existsSync(htmlPath)).toBe(true);
      expect(existsSync(coverPath)).toBe(true);
    }

    for (const id of ["sales-csv", "mortgage-calculator", "code-review", "community-saas-pricing-prototype"]) {
      expect(getUseCase(id)?.demo).toBeDefined();
    }

    const homepageFeatured = getUseCasesFor("featured").slice(0, 8);
    const practicalPlayable = homepageFeatured.filter(u => u.demo && u.category !== "games");
    expect(practicalPlayable.length).toBeGreaterThanOrEqual(5);

    // Bidirectional Agent -> Gallery demo linkage
    expect(getPlayableDemosForAgent("data-analyst").some(d => d.id === "sales-csv")).toBe(true);
    expect(getPlayableDemosForAgent("code-mentor").some(d => d.id === "code-review")).toBe(true);
    expect(getPlayableDemosForAgent("community-ui-wireframe-studio").some(d => d.id === "community-saas-pricing-prototype")).toBe(true);
  });

  it("keeps exact 5 CORS-restricted providers transparently marked as non-browserDirect", () => {
    const proxied = MODEL_PROVIDERS.filter(p => !PROVIDERS[p].browserDirect);
    expect(proxied).toEqual(["openai", "deepseek", "xai", "zhipu", "siliconflow"]);
  });
});

describe("Community JSON catalogs & GitHub PR submission helpers", () => {
  it("loads validated community agents and use cases into the catalogs", () => {
    expect(COMMUNITY_AGENTS.length).toBeGreaterThanOrEqual(3);
    expect(COMMUNITY_AGENTS.every(a => a.community === true)).toBe(true);
    expect(BUILTIN_AGENTS.length).toBeGreaterThan(12);
    expect(COMMUNITY_USE_CASES.length).toBeGreaterThanOrEqual(1);
    expect(USE_CASES.some(u => u.community === true)).toBe(true);
  });

  it("rejects reserved ids, unsafe author URLs, and malformed entries", () => {
    const parsed = parseCommunityAgents(
      [
        { id: "game-builder", name: "Hijack", systemPrompt: "bad" },
        { id: "INVALID ID", name: "Bad slug", systemPrompt: "bad" },
        {
          id: "community-valid-agent",
          name: "Valid Helper",
          description: "Helpful",
          category: "Development",
          tags: ["#SQL", "sql", "db"],
          avatar: "⚡",
          author: "@alice",
          authorUrl: "javascript:alert(1)",
          systemPrompt: "Be helpful.",
        },
      ],
      new Set(["game-builder"]),
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe("community-valid-agent");
    expect(parsed[0].authorUrl).toBeUndefined();
    expect(parsed[0].tags).toEqual(["sql", "db"]);
    expect(parsed[0].community).toBe(true);
  });

  it("generates schema-valid JSON entries and pre-filled GitHub Issue URLs", () => {
    const agentEntry = buildCommunityAgentEntry({
      name: "Regex Coach",
      description: "Explains and tests regular expressions",
      category: "Development",
      tags: ["regex", "coding"],
      avatar: "🔍",
      author: "octocat",
      model: "gemini-4-hydrogen",
      systemPrompt: "Explain regex clearly.",
      starters: ["Explain ^[a-z]+$"],
    });
    expect(agentEntry.id).toBe("community-regex-coach");
    expect(agentEntry.author).toBe("@octocat");
    expect(agentEntry.authorUrl).toBe("https://github.com/octocat");
    expect(parseCommunityAgents([agentEntry])).toHaveLength(1);

    const ucEntry = buildCommunityUseCaseEntry({
      title: "API Status Page",
      description: "Live status dashboard mockup",
      category: "websites",
      emoji: "🟢",
      agentId: "web-builder",
      author: "@octocat",
      prompt: "Build an API status dashboard HTML page.",
    });
    expect(ucEntry.id).toBe("community-api-status-page");
    expect(ucEntry.demo.src).toBe("/examples/sites/api-status-page.html");
    const parsedUc = parseCommunityUseCases([ucEntry]);
    expect(parsedUc).toHaveLength(1);
    expect(parsedUc[0].demo?.src).toBe("/examples/sites/api-status-page.html");

    // Reject path traversal in community demo paths
    const unsafeUc = parseCommunityUseCases([
      {
        ...ucEntry,
        id: "community-unsafe-path",
        demo: { src: "/examples/../../etc/passwd.html", cover: "https://evil.com/x.jpg", remixPrompt: "x" },
      },
    ]);
    expect(unsafeUc[0].demo).toBeUndefined();

    const issueUrl = buildGitHubIssueSubmissionUrl("agent", agentEntry.name, JSON.stringify(agentEntry, null, 2));
    expect(issueUrl).toContain("github.com/Stan370/TonyChat/issues/new");
    expect(issueUrl).toContain("community-agents.json");
    expect(issueUrl).toContain("community-regex-coach");
  });
});
