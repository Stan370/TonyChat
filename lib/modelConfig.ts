import { MODEL_PROVIDERS, PREFIXED_PROVIDERS, PROVIDERS, isModelProvider } from "@/lib/providers";
import type { ModelProvider, ModelProviderConfig, ProviderAvailability, ResolvedModel } from "@/lib/types";

/*
 * Model catalog. Last reviewed 2026-12-21 against official provider docs:
 *   - Anthropic: https://platform.claude.com/docs/en/about-claude/models
 *   - OpenAI:    https://developers.openai.com/api/docs/models/all
 *   - Google:    https://ai.google.dev/gemini-api/docs/models
 *   - DeepSeek:  https://api-docs.deepseek.com/
 *   - xAI:       https://docs.x.ai/docs/models
 *
 * BYOK users also receive live discovered models from their provider APIs on
 * key verification, and can enter any newly released model id directly without
 * waiting for a catalog update.
 */

export const claudeConfig: ModelProviderConfig[] = [
  {
    modelProvider: "claude",
    model: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    description: "Anthropic's default workhorse for coding, reasoning, and agentic work.",
    maxTokens: 128000,
    contextK: 1000,
    vision: true,
    reasoning: true,
    effort: "medium",
    default: true,
  },
  {
    modelProvider: "claude",
    model: "claude-fable-5-2",
    label: "Claude Fable 5.2",
    description: "Anthropic's flagship frontier model for the hardest long-horizon tasks.",
    maxTokens: 128000,
    contextK: 1000,
    vision: true,
    reasoning: true,
    effort: "medium",
  },
  {
    modelProvider: "claude",
    model: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    description: "Fast and capable for everyday chat, writing, and development.",
    maxTokens: 128000,
    contextK: 1000,
    vision: true,
    reasoning: true,
    effort: "low",
  },
  {
    modelProvider: "claude",
    model: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    description: "Fastest and lowest-cost Claude model for lightweight tasks.",
    maxTokens: 128000,
    contextK: 1000,
    vision: true,
    effort: "low",
  },
];

export const openaiConfig: ModelProviderConfig[] = [
  {
    modelProvider: "openai",
    model: "gpt-6.2-sol",
    label: "GPT-6.2 Sol",
    description: "OpenAI's balanced GPT-6 workhorse for coding, writing, and agents.",
    maxTokens: 128000,
    contextK: 1050,
    vision: true,
    reasoning: true,
    default: true,
  },
  {
    modelProvider: "openai",
    model: "gpt-6.3-astra",
    label: "GPT-6.3 Astra",
    description: "OpenAI's flagship reasoning and advanced coding model.",
    maxTokens: 128000,
    contextK: 1050,
    vision: true,
    reasoning: true,
  },
  {
    modelProvider: "openai",
    model: "gpt-6.1-terra",
    label: "GPT-6.1 Terra",
    description: "Fast, efficient multimodal model for visual reasoning and everyday tasks.",
    maxTokens: 64000,
    contextK: 1050,
    vision: true,
  },
  {
    modelProvider: "openai",
    model: "gpt-6-luna",
    label: "GPT-6 Luna",
    description: "Lowest-cost, low-latency GPT-6 model for high-volume tasks.",
    maxTokens: 64000,
    contextK: 1050,
    vision: true,
  },
];

export const geminiConfig: ModelProviderConfig[] = [
  {
    modelProvider: "gemini",
    model: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    description: "Google's fast Gemini 4 everyday & agent model. Included in the free tier.",
    maxTokens: 65536,
    contextK: 1000,
    vision: true,
    reasoning: true,
    free: true,
    default: true,
  },
  {
    modelProvider: "gemini",
    model: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    description: "High-throughput Flash workhorse. Included in the free tier.",
    maxTokens: 65536,
    contextK: 1000,
    vision: true,
    free: true,
  },
  {
    modelProvider: "gemini",
    model: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    description: "Ultra-fast, lowest-cost Gemini model. Included in the free tier.",
    maxTokens: 32768,
    contextK: 1000,
    vision: true,
    free: true,
  },
  {
    modelProvider: "gemini",
    model: "gemma-4",
    label: "Gemma 4",
    description: "Google's open-weights multimodal model on the free API tier.",
    maxTokens: 32768,
    vision: true,
    free: true,
  },
  {
    modelProvider: "gemini",
    model: "gemini-4-neon",
    label: "Gemini 4 Neon",
    description: "Balanced Gemini 4 model for complex coding and reasoning. Paid tier.",
    maxTokens: 65536,
    contextK: 1000,
    vision: true,
    reasoning: true,
  },
  {
    modelProvider: "gemini",
    model: "gemini-4-carbon",
    label: "Gemini 4 Carbon",
    description: "Google's heavyweight long-horizon reasoning & engineering model. Paid tier.",
    maxTokens: 65536,
    contextK: 1000,
    vision: true,
    reasoning: true,
  },
  {
    modelProvider: "gemini",
    model: "gemini-4-argon",
    label: "Gemini 4 Argon",
    description: "Frontier reasoning model for deep technical tasks. Paid tier.",
    maxTokens: 65536,
    contextK: 1000,
    vision: true,
    reasoning: true,
  },
];

const prefixed = (
  provider: ModelProvider,
  apiModel: string,
  rest: Omit<ModelProviderConfig, "modelProvider" | "model" | "apiModel">,
): ModelProviderConfig => ({
  modelProvider: provider,
  model: `${provider}:${apiModel}`,
  apiModel,
  maxTokens: PROVIDERS[provider].maxTokens,
  ...rest,
});

export const deepseekConfig: ModelProviderConfig[] = [
  prefixed("deepseek", "deepseek-flash", {
    label: "DeepSeek-V4.1 Flash",
    description: "Fast, ultra-low-cost coding & agent MoE model.",
    reasoning: true,
    default: true,
  }),
  prefixed("deepseek", "deepseek-reasoner", {
    label: "DeepSeek Reasoner (V4 Pro)",
    description: "Deep reasoning model for complex math, logic, and architecture.",
    reasoning: true,
  }),
];

export const xaiConfig: ModelProviderConfig[] = [
  prefixed("xai", "grok-4.7", {
    label: "Grok 4.7",
    description: "xAI's flagship reasoning and coding model (500K context).",
    contextK: 500,
    vision: true,
    reasoning: true,
    default: true,
  }),
  prefixed("xai", "grok-4.3", {
    label: "Grok 4.3",
    description: "1M-context Grok model for large documents and codebases.",
    contextK: 1000,
    vision: true,
  }),
];

/** Free and free-tier providers. Runtime discovery adds more models to these lists. */
export const freeProviderConfig: ModelProviderConfig[] = [
  prefixed("openrouter", "openrouter/free", {
    label: "Free router (auto)",
    description: "OpenRouter automatically routes to an available :free model.",
    free: true,
    default: true,
  }),
  prefixed("groq", "openai/gpt-oss-120b", {
    label: "GPT-OSS 120B",
    description: "OpenAI's open-weight flagship on Groq's ultra-fast hardware.",
    free: true,
    reasoning: true,
    default: true,
  }),
  prefixed("groq", "qwen/qwen3.8-27b", {
    label: "Qwen 3.8 27B",
    description: "Fast, capable open model for coding and instructions on Groq.",
    free: true,
  }),
  prefixed("groq", "openai/gpt-oss-20b", {
    label: "GPT-OSS 20B",
    description: "Compact, ultra-low-latency open-weight model on Groq.",
    free: true,
  }),
  prefixed("mistral", "mistral-small-latest", {
    label: "Mistral Small",
    description: "Fast general model. Free on the Experiment plan.",
    free: true,
    default: true,
  }),
  prefixed("mistral", "mistral-medium-latest", {
    label: "Mistral Medium",
    description: "Stronger general model. Free on the Experiment plan.",
    free: true,
  }),
  prefixed("mistral", "mistral-large-latest", {
    label: "Mistral Large",
    description: "Mistral's largest model. Free on the Experiment plan.",
    free: true,
  }),
  prefixed("mistral", "codestral-latest", {
    label: "Codestral",
    description: "Mistral's dedicated coding model. Free on the Experiment plan.",
    free: true,
  }),
  prefixed("zhipu", "glm-4.7-flash", {
    label: "GLM-4.7-Flash",
    description: "Free hybrid-reasoning 30B MoE model, 200K context.",
    contextK: 200,
    reasoning: true,
    free: true,
    default: true,
  }),
  prefixed("zhipu", "glm-4-flash-250414", {
    label: "GLM-4-Flash",
    description: "Free fast model, 128K context.",
    contextK: 128,
    free: true,
  }),
  prefixed("siliconflow", "Qwen/Qwen3-8B", {
    label: "Qwen3 8B",
    description: "Free small Qwen3 model on SiliconFlow.",
    free: true,
    default: true,
  }),
  prefixed("siliconflow", "THUDM/GLM-4-9B-0414", {
    label: "GLM-4 9B",
    description: "Free small GLM model on SiliconFlow.",
    free: true,
  }),
  prefixed("siliconflow", "deepseek-ai/DeepSeek-R1-0528-Qwen3-8B", {
    label: "DeepSeek-R1 Qwen3 8B",
    description: "Free small reasoning model on SiliconFlow.",
    reasoning: true,
    free: true,
  }),
];

// Combined model configurations
export const allModelConfigs: ModelProviderConfig[] = [
  ...claudeConfig,
  ...openaiConfig,
  ...geminiConfig,
  ...deepseekConfig,
  ...xaiConfig,
  ...freeProviderConfig,
];

/**
 * Retired ids that earlier versions of TonyChat offered, mapped to their
 * closest current replacement.
 */
export const LEGACY_MODEL_ALIASES: Record<string, string> = {
  // Anthropic
  "claude-2.1": "claude-sonnet-5-5",
  "claude-2.0": "claude-sonnet-5-5",
  "claude-instant-1.2": "claude-haiku-5-5",
  "claude-3.0": "claude-sonnet-5-5",
  "claude-3-opus-20240229": "claude-opus-5-5",
  "claude-3-sonnet-20240229": "claude-sonnet-5-5",
  "claude-3-5-sonnet-20240620": "claude-sonnet-5-5",
  "claude-3-haiku-20240307": "claude-haiku-5-5",
  "claude-fable-5-1": "claude-fable-5-2",
  // OpenAI
  "gpt-4": "gpt-6.2-sol",
  "gpt-4-32k": "gpt-6.2-sol",
  "gpt-4o": "gpt-6.2-sol",
  "gpt-4o-2024-05-13": "gpt-6.2-sol",
  "gpt-4o-2024-08-06": "gpt-6.2-sol",
  "chatgpt-4o-latest": "gpt-6.2-sol",
  "gpt-4o-mini": "gpt-6.1-terra",
  "gpt-4o-mini-2024-07-18": "gpt-6.1-terra",
  "gpt-3.5-turbo": "gpt-6-luna",
  "gpt-5.5": "gpt-6.2-sol",
  "gpt-5.6-sol": "gpt-6.2-sol",
  "gpt-5.6-terra": "gpt-6.1-terra",
  "gpt-5.6-luna": "gpt-6-luna",
  // Google
  "gemini-pro": "gemini-4-hydrogen",
  "gemini-pro-vision": "gemini-4-hydrogen",
  "gemini-1.0-pro": "gemini-4-hydrogen",
  "gemini-1.5-flash": "gemini-4-hydrogen",
  "gemini-1.5-pro": "gemini-4-neon",
  "gemini-3.1-flash-lite": "gemini-3.5-flash-lite",
  "gemini-3.1-pro-preview": "gemini-4-neon",
};

/** Infer the provider from an unprefixed model id. */
export function inferProvider(model: string): ModelProvider | undefined {
  const id = model.toLowerCase();
  if (id.startsWith("claude")) return "claude";
  if (id.startsWith("gemini") || id.startsWith("gemma")) return "gemini";
  if (/^(gpt|chatgpt|o\d|text-davinci|davinci|babbage)/.test(id)) return "openai";
  if (id.startsWith("deepseek")) return "deepseek";
  if (id.startsWith("grok")) return "xai";
  return undefined;
}

/** Map a clearly retired id to the closest current model by tier. */
function legacyReplacement(model: string, provider: ModelProvider): string {
  const id = model.toLowerCase();
  switch (provider) {
    case "claude":
      if (/haiku|instant/.test(id)) return "claude-haiku-5-5";
      if (/fable|mythos/.test(id)) return "claude-fable-5-2";
      if (/opus/.test(id)) return "claude-opus-5-5";
      return "claude-sonnet-5-5";
    case "openai":
      if (/nano|luna/.test(id)) return "gpt-6-luna";
      if (/mini|terra|3\.5/.test(id)) return "gpt-6.1-terra";
      if (/astra|pro/.test(id)) return "gpt-6.3-astra";
      return "gpt-6.2-sol";
    case "gemini":
      if (/lite/.test(id)) return "gemini-3.5-flash-lite";
      if (/pro|ultra|neon|carbon|argon/.test(id)) return "gemini-4-neon";
      return "gemini-4-hydrogen";
    case "deepseek":
      return "deepseek:deepseek-flash";
    case "xai":
      return "xai:grok-4.7";
    default:
      return allModelConfigs[0].model;
  }
}

/** Patterns for clearly retired model ids that shouldn't pass through unlisted. */
function isLikelyRetiredId(id: string): boolean {
  const lower = id.toLowerCase();
  return /^(gpt-3|gpt-4(?!\.)|gpt-4o|text-davinci|davinci|babbage|claude-2|claude-3(?!\.)|claude-instant|gemini-1\.|gemini-pro)/.test(lower);
}

// Helper functions

/** Unique reference for a provider's API model id. */
export function modelRef(provider: ModelProvider, apiModel: string): string {
  return PREFIXED_PROVIDERS.includes(provider) ? `${provider}:${apiModel}` : apiModel;
}

/**
 * Split "provider:apiId" references. Accepts any valid ModelProvider prefix so
 * BYOK users can also explicitly pin first-party or custom models ("openai:...", "custom:...").
 */
export function parseModelRef(ref: string): { provider: ModelProvider; apiModel: string } | undefined {
  const colon = ref.indexOf(":");
  if (colon <= 0) return undefined;
  const provider = ref.slice(0, colon);
  const apiModel = ref.slice(colon + 1);
  if (!isModelProvider(provider) || !apiModel) return undefined;
  return { provider, apiModel };
}

/** The id to send to the provider's API. */
export function apiModelId(config: ModelProviderConfig): string {
  return config.apiModel ?? parseModelRef(config.model)?.apiModel ?? config.model;
}

/** A catalog-style entry for a model that is only known by reference (discovered or typed by a user). */
export function describeUnknownModel(ref: string): ModelProviderConfig | undefined {
  const parsed = parseModelRef(ref);
  if (parsed) {
    const { provider, apiModel } = parsed;
    return {
      modelProvider: provider,
      model: ref,
      apiModel,
      label: apiModel.replace(/:free$/, ""),
      free: PROVIDERS[provider].pricing === "free" || apiModel.endsWith(":free"),
      discovered: true,
      maxTokens: PROVIDERS[provider].maxTokens,
    };
  }
  const inferred = inferProvider(ref);
  if (inferred && !isLikelyRetiredId(ref) && /^[\w.\-/:@+]{2,120}$/.test(ref)) {
    return {
      modelProvider: inferred,
      model: ref,
      apiModel: ref,
      label: ref,
      free: PROVIDERS[inferred].pricing === "free",
      discovered: true,
      maxTokens: PROVIDERS[inferred].maxTokens,
    };
  }
  return undefined;
}

export function getModelsByProvider(provider: ModelProvider, extra: ModelProviderConfig[] = []): ModelProviderConfig[] {
  const seen = new Set<string>();
  return [...allModelConfigs, ...extra].filter(config => {
    if (config.modelProvider !== provider || seen.has(config.model)) return false;
    seen.add(config.model);
    return true;
  });
}

export function getDefaultModel(provider: ModelProvider, extra: ModelProviderConfig[] = []): ModelProviderConfig | undefined {
  const models = getModelsByProvider(provider, extra);
  return models.find(m => m.default) ?? models[0];
}

/** Built-in catalog lookup. Use resolveModel() for anything user- or storage-supplied. */
export function getModelConfig(model: string): ModelProviderConfig | undefined {
  return allModelConfigs.find(config => config.model === model);
}

/** Catalog or discovered entry, or a description built from a valid model reference. */
export function findModel(ref: string, extra: ModelProviderConfig[] = []): ModelProviderConfig | undefined {
  const known = getModelConfig(ref) ?? extra.find(m => m.model === ref);
  if (known) return known;
  // Don't treat explicitly retired aliases as custom models.
  if (LEGACY_MODEL_ALIASES[ref]) return undefined;
  return describeUnknownModel(ref);
}

/** Human-readable name for any model reference. */
export function modelLabel(ref: string, extra: ModelProviderConfig[] = []): string {
  const direct = getModelConfig(ref) ?? extra.find(m => m.model === ref);
  if (direct) return direct.label;
  const alias = LEGACY_MODEL_ALIASES[ref];
  if (alias) return getModelConfig(alias)?.label ?? ref;
  return describeUnknownModel(ref)?.label ?? ref;
}

/**
 * Resolve any model reference (current, discovered, custom, or retired) to a
 * model entry. Known retired ids migrate via LEGACY_MODEL_ALIASES; newly released
 * or user-entered ids pass through without being downgraded.
 */
export function resolveModel(
  model: string | undefined,
  fallbackProvider?: ModelProvider,
  extra: ModelProviderConfig[] = [],
): ResolvedModel | undefined {
  if (model) {
    const exact = getModelConfig(model) ?? extra.find(m => m.model === model);
    if (exact) return { config: exact };

    const alias = LEGACY_MODEL_ALIASES[model];
    if (alias) {
      const target = getModelConfig(alias);
      if (target) return { config: target, migratedFrom: model };
    }

    // Explicit provider:apiId or modern unlisted first-party model id passes through directly.
    const dynamic = describeUnknownModel(model);
    if (dynamic) return { config: dynamic };

    const provider = inferProvider(model);
    if (provider) {
      return { config: getModelConfig(legacyReplacement(model, provider))!, migratedFrom: model };
    }
  }
  const fallback = fallbackProvider ? getDefaultModel(fallbackProvider, extra) : undefined;
  if (fallback) return { config: fallback, migratedFrom: model };
  return undefined;
}

/**
 * Pick the best default model for a specific provider, preferring verified
 * discovered models when available so newly connected keys pick a model the
 * account actually supports.
 */
export function pickProviderDefaultModel(
  provider: ModelProvider,
  discovered?: ModelProviderConfig[],
  extra: ModelProviderConfig[] = [],
): ModelProviderConfig | undefined {
  const discoveredForProvider = (discovered ?? []).filter(m => m.modelProvider === provider);
  if (discoveredForProvider.length > 0) {
    const explicitDefault = discoveredForProvider.find(m => m.default);
    if (explicitDefault) return explicitDefault;

    const discoveredIds = new Set<string>();
    for (const m of discoveredForProvider) {
      discoveredIds.add(m.model);
      discoveredIds.add(apiModelId(m));
    }

    const builtin = getModelsByProvider(provider);
    const builtinDefault = builtin.find(m => m.default);
    if (builtinDefault && (discoveredIds.has(builtinDefault.model) || discoveredIds.has(apiModelId(builtinDefault)))) {
      return builtinDefault;
    }
    const matchingBuiltin = builtin.find(m => discoveredIds.has(m.model) || discoveredIds.has(apiModelId(m)));
    if (matchingBuiltin) return matchingBuiltin;

    if (provider === "gemini") {
      return (
        discoveredForProvider.find(m => {
          const id = apiModelId(m);
          return /^gemini-/i.test(id) && /flash|hydrogen/i.test(id) && !/lite|exp|preview|thinking|-\d{3}$/i.test(id);
        }) ??
        discoveredForProvider.find(m => /^gemini-.*(flash|hydrogen)/i.test(apiModelId(m))) ??
        discoveredForProvider.find(m => /^gemini-/i.test(apiModelId(m))) ??
        discoveredForProvider[0]
      );
    }
    if (provider === "openai") {
      return (
        discoveredForProvider.find(m => /^gpt-/i.test(apiModelId(m)) && !/-\d{4}-\d{2}-\d{2}$/.test(apiModelId(m))) ??
        discoveredForProvider.find(m => /^gpt-/i.test(apiModelId(m))) ??
        discoveredForProvider[0]
      );
    }
    if (provider === "claude") {
      return (
        discoveredForProvider.find(m => /^claude-(sonnet|opus)/i.test(apiModelId(m))) ??
        discoveredForProvider[0]
      );
    }
    return discoveredForProvider[0];
  }

  return getDefaultModel(provider, extra);
}

export interface PickAvailableModelOptions {
  freeOnly?: boolean;
  /**
   * Providers configured with the visitor's own BYOK keys/endpoints.
   * When at least one BYOK provider is configured, Auto selection prefers
   * the visitor's own providers over server-provided fallback keys.
   */
  userAvailability?: ProviderAvailability | null;
  /**
   * Explicit model chosen for the current chat or composer; honored whenever
   * its provider is available (even if backed by a server key).
   */
  explicitModel?: string;
}

/**
 * Pick the model to use: an explicit choice if available, otherwise preferring
 * the visitor's own BYOK providers (matching `preferred` first, then BYOK
 * default), and finally falling back to any available provider.
 */
export function pickAvailableModel(
  preferred: (string | undefined)[],
  availability: ProviderAvailability | null,
  extra: ModelProviderConfig[] = [],
  options?: PickAvailableModelOptions,
): ModelProviderConfig {
  const matchesFilter = (cfg: ModelProviderConfig) => !options?.freeOnly || Boolean(cfg.free);
  const isAvailable = (provider: ModelProvider) => !availability || Boolean(availability[provider]);

  if (options?.explicitModel) {
    const explicit = resolveModel(options.explicitModel, undefined, extra);
    if (explicit && matchesFilter(explicit.config) && isAvailable(explicit.config.modelProvider)) {
      return explicit.config;
    }
  }

  const userAvail = options?.userAvailability ?? null;
  const hasUserProviders = Boolean(userAvail && MODEL_PROVIDERS.some(p => userAvail[p]));

  if (hasUserProviders && userAvail) {
    for (const ref of preferred) {
      const resolved = resolveModel(ref, undefined, extra);
      if (resolved && matchesFilter(resolved.config) && userAvail[resolved.config.modelProvider]) {
        return resolved.config;
      }
    }
    for (const provider of MODEL_PROVIDERS) {
      if (!userAvail[provider]) continue;
      const models = getModelsByProvider(provider, extra).filter(matchesFilter);
      const fallback = models.find(m => m.default) ?? models[0];
      if (fallback) return fallback;
    }
  }

  for (const ref of preferred) {
    const resolved = resolveModel(ref, undefined, extra);
    if (resolved && matchesFilter(resolved.config) && isAvailable(resolved.config.modelProvider)) {
      return resolved.config;
    }
  }
  if (availability) {
    for (const provider of MODEL_PROVIDERS) {
      if (!availability[provider]) continue;
      const models = getModelsByProvider(provider, extra).filter(matchesFilter);
      const fallback = models.find(m => m.default) ?? models[0];
      if (fallback) return fallback;
    }
  }
  const anyFallback = [...allModelConfigs, ...extra].find(matchesFilter);
  return anyFallback ?? allModelConfigs[0];
}

const RETRYABLE_HTTP_STATUSES = new Set([404, 408, 413, 429, 500, 502, 503, 504, 529]);
const FREE_BACKUP_PROVIDER_ORDER: ModelProvider[] = ["openrouter", "gemini", "groq", "mistral", "zhipu", "siliconflow", "ollama"];

/** True when a chat failure looks like a rate limit (429), timeout, overload, or unavailable model. */
export function isRetryableModelError(message: string, status?: number): boolean {
  if (typeof status === "number" && RETRYABLE_HTTP_STATUSES.has(status)) return true;
  return /429|rate[\s-]?limit|quota|too many requests|timed?\s*out|timeout|overloaded|503|502|504|529|capacity|temporarily unavailable|upstream|not available/i.test(
    message,
  );
}

export interface FallbackModelSuggestions {
  /** Ready alternative models the user can switch to & retry in 1 click. */
  models: ModelProviderConfig[];
  /** Unconfigured free-tier providers offered as a quick backup when few ready alternatives exist. */
  connectProviders: ModelProvider[];
}

/**
 * Recommend ready fallback models (prioritizing free models on other providers,
 * then alternative free models on the same provider, then any other ready models)
 * when the current model hits 429 rate limits, timeouts, or upstream failures.
 */
export function getFallbackModelSuggestions(
  currentModelId: string | undefined,
  catalog: {
    models: ModelProviderConfig[];
    availability: ProviderAvailability | null;
    userAvailability?: ProviderAvailability | null;
  },
  limit = 3,
): FallbackModelSuggestions {
  const { models, availability, userAvailability } = catalog;
  const resolved = currentModelId ? resolveModel(currentModelId, undefined, models)?.config : undefined;
  const currentId = resolved?.model ?? currentModelId;
  const failedProvider = resolved?.modelProvider;

  const isReady = (provider: ModelProvider) => Boolean(userAvailability?.[provider] || availability?.[provider]);
  const readyModels = models.filter(m => isReady(m.modelProvider) && m.model !== currentId && m.model !== currentModelId);

  const picked: ModelProviderConfig[] = [];
  const seen = new Set<string>();
  const add = (candidate: ModelProviderConfig | undefined) => {
    if (!candidate || seen.has(candidate.model) || picked.length >= limit) return;
    seen.add(candidate.model);
    picked.push(candidate);
  };

  // 1. Default/best ready free model from each OTHER free-tier provider first.
  for (const provider of FREE_BACKUP_PROVIDER_ORDER) {
    if (provider === failedProvider || !isReady(provider)) continue;
    const providerFree = readyModels.filter(m => m.modelProvider === provider && m.free);
    add(providerFree.find(m => m.default) ?? providerFree[0]);
  }

  // 2. Alternative ready free models on the SAME provider (e.g. another OpenRouter :free or Gemini Flash model).
  if (failedProvider) {
    const sameProviderFree = readyModels.filter(m => m.modelProvider === failedProvider && m.free);
    const defaultFirst = [...sameProviderFree.filter(m => m.default), ...sameProviderFree.filter(m => !m.default)];
    for (const m of defaultFirst) add(m);
  }

  // 3. Any other ready provider's default model (even paid/custom).
  for (const provider of MODEL_PROVIDERS) {
    if (provider === failedProvider || !isReady(provider)) continue;
    const providerModels = readyModels.filter(m => m.modelProvider === provider);
    add(providerModels.find(m => m.default) ?? providerModels[0]);
  }

  // 4. Fill remaining slots with additional ready free models across other providers, then any remaining ready models.
  for (const provider of FREE_BACKUP_PROVIDER_ORDER) {
    if (provider === failedProvider || !isReady(provider)) continue;
    for (const m of readyModels.filter(m => m.modelProvider === provider && m.free)) add(m);
  }
  for (const m of readyModels) add(m);

  // Suggest up to 2 unconfigured free-tier providers as quick backups when < 2 providers are ready.
  const readyProviderCount = MODEL_PROVIDERS.filter(isReady).length;
  const connectProviders: ModelProvider[] = [];
  if (readyProviderCount < 2 || picked.length < 2) {
    for (const p of ["openrouter", "gemini", "groq", "mistral"] as ModelProvider[]) {
      if (p !== failedProvider && !isReady(p) && connectProviders.length < 2) {
        connectProviders.push(p);
      }
    }
  }

  return { models: picked, connectProviders };
}
