import { describe, expect, it } from "vitest";
import { getDb, isDatabaseConfigured, isNeonDatabaseUrl } from "@/lib/db";
import { mergeSnapshots, sanitizeSyncSnapshot, type SyncSnapshot } from "@/lib/syncMerge";

describe("cloudSync merge & privacy guarantees", () => {
  it("strips any unexpected or API-key fields during snapshot sanitization", () => {
    const dirty = {
      apiKeys: { openai: "sk-secret" },
      providerKeys: { gemini: { key: "AIza-secret" } },
      customAgents: [
        {
          id: "custom-1",
          name: "SQL Helper",
          description: "Writes SQL",
          avatar: "🗄️",
          category: "Development",
          tags: ["sql"],
          author: "You",
          systemPrompt: "You write clean SQL.",
          apiKey: "should-be-dropped",
        },
      ],
      favorites: ["code-mentor", "code-mentor", ""],
      conversations: [
        {
          id: "c-1",
          agentId: "code-mentor",
          title: "Debug query",
          createdAt: "2026-12-20T10:00:00.000Z",
          updatedAt: "2026-12-20T10:05:00.000Z",
          pendingPrompt: "should-not-sync",
        },
      ],
      messages: {
        "c-1": [{ role: "user", content: "Hello" }],
        "c-orphan": [{ role: "user", content: "Orphan message ignored" }],
      },
    };

    const clean = sanitizeSyncSnapshot(dirty);
    expect("apiKeys" in clean).toBe(false);
    expect("providerKeys" in clean).toBe(false);
    expect("apiKey" in (clean.customAgents[0] as unknown as Record<string, unknown>)).toBe(false);
    expect(clean.favorites).toEqual(["code-mentor"]);
    expect("pendingPrompt" in clean.conversations[0]).toBe(false);
    expect(Object.keys(clean.messages)).toEqual(["c-1"]);
  });

  it("merges local and cloud conversations by newest updatedAt and unions favorites/agents", () => {
    const local: SyncSnapshot = {
      customAgents: [
        {
          id: "custom-local",
          name: "Local Bot",
          description: "",
          avatar: "🤖",
          category: "General",
          tags: [],
          author: "You",
          systemPrompt: "Local prompt",
          custom: true,
        },
      ],
      favorites: ["game-builder"],
      conversations: [
        {
          id: "c-shared",
          agentId: "code-mentor",
          title: "Newer local title",
          createdAt: "2026-12-20T10:00:00.000Z",
          updatedAt: "2026-12-21T12:00:00.000Z",
        },
        {
          id: "c-local-only",
          agentId: "tonychat-assistant",
          title: "Offline chat",
          createdAt: "2026-12-21T11:00:00.000Z",
          updatedAt: "2026-12-21T11:00:00.000Z",
        },
      ],
      messages: {
        "c-shared": [
          { role: "user", content: "Hi" },
          { role: "assistant", content: "Hello!" },
        ],
        "c-local-only": [{ role: "user", content: "Saved offline" }],
      },
    };

    const cloud: SyncSnapshot = {
      customAgents: [
        {
          id: "custom-cloud",
          name: "Cloud Bot",
          description: "",
          avatar: "☁️",
          category: "General",
          tags: [],
          author: "You",
          systemPrompt: "Cloud prompt",
          custom: true,
        },
      ],
      favorites: ["code-mentor"],
      conversations: [
        {
          id: "c-shared",
          agentId: "code-mentor",
          title: "Older cloud title",
          createdAt: "2026-12-20T10:00:00.000Z",
          updatedAt: "2026-12-20T10:05:00.000Z",
        },
      ],
      messages: {
        "c-shared": [{ role: "user", content: "Hi" }],
      },
    };

    const merged = mergeSnapshots(local, cloud);
    expect(merged.favorites.sort()).toEqual(["code-mentor", "game-builder"]);
    expect(merged.customAgents.map(a => a.id).sort()).toEqual(["custom-cloud", "custom-local"]);
    expect(merged.conversations.map(c => c.id)).toEqual(["c-shared", "c-local-only"]);
    expect(merged.conversations[0].title).toBe("Newer local title");
    expect(merged.messages["c-shared"]).toHaveLength(2);
  });

  it("degrades cleanly to null DB when DATABASE_URL is not configured", () => {
    const prev = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      expect(isDatabaseConfigured()).toBe(false);
      expect(getDb()).toBeNull();
    } finally {
      if (prev !== undefined) process.env.DATABASE_URL = prev;
    }
  });

  it("detects Neon PostgreSQL URLs for serverless driver selection", () => {
    expect(isNeonDatabaseUrl("postgresql://user:pass@ep-cool-123-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require")).toBe(true);
    expect(isNeonDatabaseUrl("postgresql://postgres:postgres@localhost:5432/tonychat")).toBe(false);
    expect(isNeonDatabaseUrl("postgresql://postgres:pass@db.xyz.supabase.co:5432/postgres")).toBe(false);
    expect(isNeonDatabaseUrl("not-a-valid-url")).toBe(false);
  });
});
