import { describe, expect, it } from "vitest";
import {
  allModelConfigs,
  apiModelId,
  findModel,
  modelLabel,
  parseModelRef,
  pickAvailableModel,
  pickProviderDefaultModel,
  resolveModel,
} from "@/lib/modelConfig";
import { MODEL_PROVIDERS } from "@/lib/providers";
import type { ProviderAvailability } from "@/lib/types";

function availabilityWith(enabled: string[]): ProviderAvailability {
  return Object.fromEntries(MODEL_PROVIDERS.map(p => [p, enabled.includes(p)])) as ProviderAvailability;
}

describe("modelConfig", () => {
  it("exposes current 2026 flagship and free models across providers", () => {
    const ids = new Set(allModelConfigs.map(m => m.model));
    expect(ids.has("gpt-6.2-sol")).toBe(true);
    expect(ids.has("gpt-6.3-astra")).toBe(true);
    expect(ids.has("claude-fable-5-2")).toBe(true);
    expect(ids.has("claude-opus-5-5")).toBe(true);
    expect(ids.has("gemini-4-hydrogen")).toBe(true);
    expect(ids.has("gemini-4-neon")).toBe(true);
    expect(ids.has("deepseek:deepseek-flash")).toBe(true);
    expect(ids.has("xai:grok-4.7")).toBe(true);
  });

  it("migrates retired legacy model IDs to current replacements", () => {
    const gpt4 = resolveModel("gpt-4o");
    expect(gpt4?.config.model).toBe("gpt-6.2-sol");
    expect(gpt4?.migratedFrom).toBe("gpt-4o");

    const fable51 = resolveModel("claude-fable-5-1");
    expect(fable51?.config.model).toBe("claude-fable-5-2");
    expect(fable51?.migratedFrom).toBe("claude-fable-5-1");

    const gem15 = resolveModel("gemini-1.5-pro");
    expect(gem15?.config.model).toBe("gemini-4-neon");
    expect(gem15?.migratedFrom).toBe("gemini-1.5-pro");
  });

  it("preserves newly released or custom BYOK first-party model IDs without downgrading", () => {
    const futureGpt = resolveModel("gpt-6.9-preview");
    expect(futureGpt?.config.modelProvider).toBe("openai");
    expect(futureGpt?.config.model).toBe("gpt-6.9-preview");
    expect(futureGpt?.migratedFrom).toBeUndefined();

    const futureClaude = resolveModel("claude-opus-6-0");
    expect(futureClaude?.config.modelProvider).toBe("claude");
    expect(futureClaude?.config.model).toBe("claude-opus-6-0");
    expect(futureClaude?.migratedFrom).toBeUndefined();

    const customRef = resolveModel("custom:my-local-qwen-32b");
    expect(customRef?.config.modelProvider).toBe("custom");
    expect(apiModelId(customRef!.config)).toBe("my-local-qwen-32b");
  });

  it("parses explicit provider prefixes for both first-party and third-party providers", () => {
    expect(parseModelRef("openai:gpt-6.3-astra")).toEqual({ provider: "openai", apiModel: "gpt-6.3-astra" });
    expect(parseModelRef("custom:llama-3.3")).toEqual({ provider: "custom", apiModel: "llama-3.3" });
    expect(parseModelRef("invalid:foo")).toBeUndefined();
  });

  it("resolves friendly labels for runtime-discovered models when extraModels are provided", () => {
    const extra = [
      {
        modelProvider: "openrouter" as const,
        model: "openrouter:z-ai/glm-5.3:free",
        apiModel: "z-ai/glm-5.3:free",
        label: "GLM 5.3 (free)",
        free: true,
        discovered: true,
      },
    ];
    expect(modelLabel("openrouter:z-ai/glm-5.3:free", extra)).toBe("GLM 5.3 (free)");
    expect(findModel("openrouter:z-ai/glm-5.3:free", extra)?.free).toBe(true);
  });

  it("honors freeOnly filter in pickAvailableModel and never falls back to paid OpenAI", () => {
    const avail = availabilityWith(["openai", "gemini"]);
    const picked = pickAvailableModel(["gpt-6.2-sol"], avail, [], { freeOnly: true });
    expect(picked.modelProvider).toBe("gemini");
    expect(picked.free).toBe(true);
  });

  it("prioritizes the user's own BYOK provider (e.g. Gemini) over server-provided OpenAI in Auto mode", () => {
    const avail = availabilityWith(["openai", "gemini"]);
    const userAvail = availabilityWith(["gemini"]);

    // Default assistant (no agent.model) with no saved model -> picks user's Gemini, not server OpenAI.
    const autoDefault = pickAvailableModel([undefined, undefined], avail, [], { userAvailability: userAvail });
    expect(autoDefault.modelProvider).toBe("gemini");

    // Stale saved GPT model from earlier session -> still switches to user's Gemini.
    const staleSaved = pickAvailableModel([undefined, "gpt-6.2-sol"], avail, [], { userAvailability: userAvail });
    expect(staleSaved.modelProvider).toBe("gemini");

    // Agent recommending GPT -> still prefers user's own Gemini BYOK key in Auto mode.
    const gptAgent = pickAvailableModel(["gpt-6.2-sol", undefined], avail, [], { userAvailability: userAvail });
    expect(gptAgent.modelProvider).toBe("gemini");

    // Explicit per-chat selection still honors an available model, and falls back to BYOK if unavailable.
    const explicit = pickAvailableModel([undefined, undefined], avail, [], {
      explicitModel: "gpt-6.2-sol",
      userAvailability: userAvail,
    });
    expect(explicit.model).toBe("gpt-6.2-sol");

    const explicitUnavailable = pickAvailableModel([undefined, undefined], avail, [], {
      explicitModel: "claude-opus-5-5",
      userAvailability: userAvail,
    });
    expect(explicitUnavailable.modelProvider).toBe("gemini");
  });

  it("picks sensible provider defaults from live discovered models", () => {
    // OpenRouter: prefers openrouter/free over arbitrary first entry.
    const orDefault = pickProviderDefaultModel("openrouter", [
      { modelProvider: "openrouter", model: "openrouter:vendor/random:free", apiModel: "vendor/random:free", label: "Random", free: true, discovered: true },
      { modelProvider: "openrouter", model: "openrouter:openrouter/free", apiModel: "openrouter/free", label: "Free router (auto)", free: true, default: true, discovered: true },
    ]);
    expect(orDefault?.model).toBe("openrouter:openrouter/free");

    // Gemini: picks built-in default when present in discovered list.
    const gemBuiltin = pickProviderDefaultModel("gemini", [
      { modelProvider: "gemini", model: "gemma-4", apiModel: "gemma-4", label: "Gemma 4", discovered: true },
      { modelProvider: "gemini", model: "gemini-4-hydrogen", apiModel: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", discovered: true },
    ]);
    expect(gemBuiltin?.model).toBe("gemini-4-hydrogen");

    // Gemini: picks a general Gemini flash model when live API returns ids outside the static catalog.
    const gemLive = pickProviderDefaultModel("gemini", [
      { modelProvider: "gemini", model: "gemma-3-27b-it", apiModel: "gemma-3-27b-it", label: "Gemma 3", discovered: true },
      { modelProvider: "gemini", model: "gemini-2.5-flash", apiModel: "gemini-2.5-flash", label: "Gemini 2.5 Flash", discovered: true },
    ]);
    expect(gemLive?.model).toBe("gemini-2.5-flash");

    // Empty discovery falls back to catalog default.
    expect(pickProviderDefaultModel("gemini", [])?.model).toBe("gemini-4-hydrogen");
  });
});
