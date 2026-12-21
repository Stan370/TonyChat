// Model provider registry, shared by the browser and the server.
// Free-tier details were reviewed on 2026-12-21 and change often; the links point
// to each provider's own page for current limits.

export type ModelProvider =
  | "claude"
  | "openai"
  | "gemini"
  | "deepseek"
  | "xai"
  | "openrouter"
  | "groq"
  | "mistral"
  | "zhipu"
  | "siliconflow"
  | "ollama"
  | "custom";

/** Display and fallback order. */
export const MODEL_PROVIDERS: ModelProvider[] = [
  "claude",
  "openai",
  "gemini",
  "deepseek",
  "xai",
  "openrouter",
  "groq",
  "mistral",
  "zhipu",
  "siliconflow",
  "ollama",
  "custom",
];

export type ProviderApi = "anthropic" | "openai" | "gemini" | "openai-compatible";

export interface ProviderInfo {
  id: ModelProvider;
  label: string;
  api: ProviderApi;
  /** Dot color used in pickers. */
  color: string;
  /** Default OpenAI-compatible or first-party base URL. */
  baseURL?: string;
  /** Alternative endpoints a user key may belong to (allowlisted, never arbitrary proxy URLs). */
  regions?: Record<string, { label: string; baseURL: string }>;
  /** Server environment variables that hold an API key (first non-empty wins). */
  envKeys: string[];
  /** Server environment variable that overrides the base URL. */
  envBaseUrl?: string;
  /** Pricing for people using their own account. */
  pricing: "free" | "free-tier" | "paid";
  /** One-line summary of what's free or notable. */
  freeNote: string;
  /** Data-use caveat for free tiers. */
  privacyNote?: string;
  /** Where to create a key. */
  keyUrl?: string;
  /** Runs without a key on a server (e.g. Ollama). */
  keyless?: boolean;
  /** Visitors can paste their own key (or endpoint) in Settings. */
  byok: boolean;
  /** Visitor can connect with an empty API key (e.g. local Ollama / LM Studio / vLLM). */
  allowEmptyKey?: boolean;
  /** Visitor can enter a custom Base URL in Settings. */
  customBaseUrl?: boolean;
  /** Supports Zero-Trust direct calls from the browser (API key never touches TonyChat's server). */
  browserDirect?: boolean;
  /** How the model list is refreshed beyond the built-in catalog. */
  discovery?: "openrouter-free" | "models-endpoint";
  /** Default output cap; free tiers often limit tokens per minute. */
  maxTokens?: number;
}

export const PROVIDERS: Record<ModelProvider, ProviderInfo> = {
  claude: {
    id: "claude",
    label: "Anthropic",
    api: "anthropic",
    color: "#d97757",
    baseURL: "https://api.anthropic.com",
    envKeys: ["ANTHROPIC_API_KEY"],
    envBaseUrl: "ANTHROPIC_BASE_URL",
    pricing: "paid",
    freeNote: "Paid API. Leading quality for coding, reasoning, and long-horizon agent work.",
    keyUrl: "https://platform.claude.com/",
    byok: true,
    browserDirect: true,
    discovery: "models-endpoint",
    maxTokens: 64000,
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    api: "openai",
    color: "#10a37f",
    baseURL: "https://api.openai.com/v1",
    envKeys: ["OPENAI_API_KEY"],
    envBaseUrl: "OPENAI_BASE_URL",
    pricing: "paid",
    freeNote: "Paid API. GPT-6 family with 1M+ context, vision, and reasoning.",
    keyUrl: "https://platform.openai.com/api-keys",
    byok: true,
    discovery: "models-endpoint",
    maxTokens: 32000,
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    api: "gemini",
    color: "#4285f4",
    baseURL: "https://generativelanguage.googleapis.com",
    envKeys: ["GEMINI_API_KEY", "GOOGLE_GEMINI_API_KEY", "GOOGLE_API_KEY"],
    envBaseUrl: "GOOGLE_GEMINI_BASE_URL",
    pricing: "free-tier",
    freeNote: "Free tier (no card): Gemini 4 Hydrogen, Gemini 3.8 Flash, Flash-Lite, and Gemma 4. Neon, Carbon, and Argon need billing.",
    privacyNote: "On the free tier Google may use prompts to improve its products.",
    keyUrl: "https://aistudio.google.com/apikey",
    byok: true,
    browserDirect: true,
    discovery: "models-endpoint",
    maxTokens: 65536,
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    api: "openai-compatible",
    color: "#4d6bfe",
    baseURL: "https://api.deepseek.com/v1",
    envKeys: ["DEEPSEEK_API_KEY"],
    envBaseUrl: "DEEPSEEK_BASE_URL",
    pricing: "paid",
    freeNote: "Ultra-low-cost API for coding and deep reasoning (DeepSeek-V4.1-Flash & V4-Pro).",
    keyUrl: "https://platform.deepseek.com/api_keys",
    byok: true,
    discovery: "models-endpoint",
    maxTokens: 16000,
  },
  xai: {
    id: "xai",
    label: "xAI (Grok)",
    api: "openai-compatible",
    color: "#52525b",
    baseURL: "https://api.x.ai/v1",
    envKeys: ["XAI_API_KEY"],
    envBaseUrl: "XAI_BASE_URL",
    pricing: "paid",
    freeNote: "Paid API for Grok 4.7 and 1M-context Grok 4.3 models.",
    keyUrl: "https://console.x.ai/",
    byok: true,
    discovery: "models-endpoint",
    maxTokens: 32000,
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    api: "openai-compatible",
    color: "#6366f1",
    baseURL: "https://openrouter.ai/api/v1",
    envKeys: ["OPENROUTER_API_KEY"],
    envBaseUrl: "OPENROUTER_BASE_URL",
    pricing: "free",
    freeNote: "20+ rotating :free models (50 req/day free, 1,000/day after a one-time $10 top-up). No card needed to start.",
    privacyNote: "Some free model hosts log prompts for training.",
    keyUrl: "https://openrouter.ai/settings/keys",
    byok: true,
    browserDirect: true,
    discovery: "openrouter-free",
    maxTokens: 16000,
  },
  groq: {
    id: "groq",
    label: "Groq",
    api: "openai-compatible",
    color: "#f55036",
    baseURL: "https://api.groq.com/openai/v1",
    envKeys: ["GROQ_API_KEY"],
    envBaseUrl: "GROQ_BASE_URL",
    pricing: "free-tier",
    freeNote: "Free tier, no card: ultra-fast open models (GPT-OSS, Qwen 3.8) at ~30 req/min.",
    keyUrl: "https://console.groq.com/keys",
    byok: true,
    browserDirect: true,
    discovery: "models-endpoint",
    maxTokens: 8000,
  },
  mistral: {
    id: "mistral",
    label: "Mistral",
    api: "openai-compatible",
    color: "#fa520f",
    baseURL: "https://api.mistral.ai/v1",
    envKeys: ["MISTRAL_API_KEY"],
    envBaseUrl: "MISTRAL_BASE_URL",
    pricing: "free-tier",
    freeNote: "Free Experiment plan, no card: Mistral Small, Medium, Large, and Codestral with rate limits.",
    privacyNote: "The free plan requires agreeing that prompts may be used for training.",
    keyUrl: "https://console.mistral.ai/api-keys",
    byok: true,
    browserDirect: true,
    discovery: "models-endpoint",
    maxTokens: 16000,
  },
  zhipu: {
    id: "zhipu",
    label: "Zhipu GLM",
    api: "openai-compatible",
    color: "#3859ff",
    baseURL: "https://open.bigmodel.cn/api/paas/v4",
    regions: {
      cn: { label: "China (bigmodel.cn)", baseURL: "https://open.bigmodel.cn/api/paas/v4" },
      global: { label: "International (z.ai)", baseURL: "https://api.z.ai/api/paas/v4" },
    },
    envKeys: ["ZHIPU_API_KEY", "ZAI_API_KEY"],
    envBaseUrl: "ZHIPU_BASE_URL",
    pricing: "free-tier",
    freeNote: "GLM-4.7-Flash and GLM-4-Flash are free to call (great Chinese & English).",
    keyUrl: "https://bigmodel.cn/usercenter/proj-mgmt/apikeys",
    byok: true,
    maxTokens: 16000,
  },
  siliconflow: {
    id: "siliconflow",
    label: "SiliconFlow",
    api: "openai-compatible",
    color: "#7c3aed",
    baseURL: "https://api.siliconflow.cn/v1",
    regions: {
      cn: { label: "China (siliconflow.cn)", baseURL: "https://api.siliconflow.cn/v1" },
      global: { label: "International (siliconflow.com)", baseURL: "https://api.siliconflow.com/v1" },
    },
    envKeys: ["SILICONFLOW_API_KEY"],
    envBaseUrl: "SILICONFLOW_BASE_URL",
    pricing: "free-tier",
    freeNote: "Free small open models (Qwen3-8B, GLM-4-9B, DeepSeek-R1 distill) after account verification.",
    keyUrl: "https://cloud.siliconflow.cn/account/ak",
    byok: true,
    maxTokens: 8000,
  },
  ollama: {
    id: "ollama",
    label: "Ollama (Local)",
    api: "openai-compatible",
    color: "#64748b",
    baseURL: "http://localhost:11434/v1",
    envKeys: [],
    envBaseUrl: "OLLAMA_BASE_URL",
    pricing: "free",
    freeNote: "100% private local models. Connects directly from your browser (start Ollama with OLLAMA_ORIGINS=*) or via server OLLAMA_BASE_URL.",
    keyless: true,
    byok: true,
    allowEmptyKey: true,
    customBaseUrl: true,
    browserDirect: true,
    discovery: "models-endpoint",
  },
  custom: {
    id: "custom",
    label: "Custom OpenAI-Compatible",
    api: "openai-compatible",
    color: "#0ea5e9",
    envKeys: [],
    pricing: "paid",
    freeNote: "Bring any OpenAI-compatible API: Azure, Together, Fireworks, Cerebras, DashScope (Qwen), Kimi, LM Studio, vLLM, LiteLLM, or OneAPI.",
    byok: true,
    allowEmptyKey: true,
    customBaseUrl: true,
    browserDirect: true,
    discovery: "models-endpoint",
    maxTokens: 16000,
  },
};

export const PROVIDER_LABELS: Record<ModelProvider, string> = Object.fromEntries(
  MODEL_PROVIDERS.map(id => [id, PROVIDERS[id].label]),
) as Record<ModelProvider, string>;

export const PROVIDER_COLORS: Record<ModelProvider, string> = Object.fromEntries(
  MODEL_PROVIDERS.map(id => [id, PROVIDERS[id].color]),
) as Record<ModelProvider, string>;

export function isModelProvider(value: unknown): value is ModelProvider {
  return typeof value === "string" && (MODEL_PROVIDERS as string[]).includes(value);
}

/** Providers whose built-in catalog ids are stored with a "provider:" prefix (first-party ids stay plain). */
export const PREFIXED_PROVIDERS: ModelProvider[] = [
  "deepseek",
  "xai",
  "openrouter",
  "groq",
  "mistral",
  "zhipu",
  "siliconflow",
  "ollama",
  "custom",
];
