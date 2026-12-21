"use client";

// Browser-side persistence for agents, favorites, provider keys and conversations.
// Everything lives in localStorage (or sessionStorage for keys when chosen) so
// TonyChat works with zero database.
import { useEffect, useMemo, useState } from "react";
import { BUILTIN_AGENTS, DEFAULT_AGENT_ID, LEGACY_AGENT_IDS, getBuiltinAgent } from "@/lib/agents";
import { allModelConfigs, modelRef, resolveModel } from "@/lib/modelConfig";
import { MODEL_PROVIDERS, PROVIDERS, type ModelProvider } from "@/lib/providers";
import type { SyncSnapshot } from "@/lib/syncMerge";
import type { Agent, Attachment, ChatMessage, Conversation, ModelProviderConfig, ProviderAvailability } from "@/lib/types";

const KEYS = {
  customAgents: "tonychat.customAgents",
  favorites: "tonychat.favorites",
  recents: "tonychat.recentAgents",
  selectedModel: "tonychat.selectedModel",
  providerKeys: "tonychat.providerKeys",
  keyStorageMode: "tonychat.keyStorageMode",
  conversations: "tonychat.conversations",
  messages: (conversationId: string) => `tonychat.messages.${conversationId}`,
  /** One history per agent, written by the previous version of the chat page. */
  legacyHistoryPrefix: "tonychat.history.",
  /** Written by the original store page; read once for migration. */
  legacySelectedAgent: "selectedAgent",
};

const MAX_MESSAGES_PER_CONVERSATION = 300;
const MAX_RECENTS = 8;

// ---- Storage primitives & change notifications ---------------------------------

const listeners = new Set<() => void>();

export interface CloudSyncSink {
  upsertAgent: (agent: Agent) => void;
  deleteAgent: (id: string) => void;
  setFavorites: (favorites: string[]) => void;
  upsertConversation: (conversation: Conversation, messages?: ChatMessage[]) => void;
  deleteConversation: (id: string) => void;
}

let cloudSink: CloudSyncSink | null = null;

export function registerCloudSyncSink(sink: CloudSyncSink | null) {
  cloudSink = sink;
}

function notify() {
  listeners.forEach(listener => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", event => {
    if (!event.key || event.key.startsWith("tonychat.")) notify();
  });
}

function read<T>(key: string, fallback: T, storage: "local" | "session" = "local"): T {
  if (typeof window === "undefined") return fallback;
  try {
    const store = storage === "session" ? window.sessionStorage : window.localStorage;
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function isQuotaError(error: unknown) {
  return error instanceof DOMException && (error.name === "QuotaExceededError" || error.code === 22);
}

/** Free space by deleting the messages of the oldest conversations. */
function pruneOldestConversation(keep: string): boolean {
  const all = read<Conversation[]>(KEYS.conversations, []);
  const victim = [...all].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).find(c => KEYS.messages(c.id) !== keep);
  if (!victim) return false;
  window.localStorage.removeItem(KEYS.messages(victim.id));
  window.localStorage.setItem(KEYS.conversations, JSON.stringify(all.filter(c => c.id !== victim.id)));
  return true;
}

function write(key: string, value: unknown, { silent = false, storage = "local" }: { silent?: boolean; storage?: "local" | "session" } = {}) {
  const serialized = JSON.stringify(value);
  const store = storage === "session" ? window.sessionStorage : window.localStorage;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      store.setItem(key, serialized);
      break;
    } catch (error) {
      if (storage === "session" || !isQuotaError(error) || !pruneOldestConversation(key)) {
        console.warn(`[agentStore] could not save ${key}`, error);
        break;
      }
    }
  }
  if (!silent) notify();
}

/** Re-reads `getValue` whenever the store changes. Server render uses `initial`. */
function useStoreValue<T>(getValue: () => T, initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const update = () => setValue(getValue());
    update();
    return subscribe(update);
  }, [getValue]);
  return value;
}

export function newId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${rand}`;
}

// ---- Agents -------------------------------------------------------------------

export function getCustomAgents(): Agent[] {
  return read<Agent[]>(KEYS.customAgents, []).map(a => ({ ...a, custom: true }));
}

export function getAllAgents(): Agent[] {
  return [...BUILTIN_AGENTS, ...getCustomAgents()];
}

export function useAgents(): Agent[] {
  return useStoreValue(getAllAgents, BUILTIN_AGENTS);
}

export function findAgent(id: string | null | undefined): Agent | undefined {
  if (!id) return undefined;
  return getBuiltinAgent(id) ?? getCustomAgents().find(a => a.id === id);
}

export function getDefaultAgent(): Agent {
  return getBuiltinAgent(DEFAULT_AGENT_ID)!;
}

export function newAgentId(): string {
  return newId("custom");
}

export function saveCustomAgent(agent: Agent): Agent {
  const saved: Agent = { ...agent, custom: true, featured: false, createdAt: agent.createdAt ?? new Date().toISOString() };
  const others = getCustomAgents().filter(a => a.id !== saved.id);
  write(KEYS.customAgents, [...others, saved]);
  cloudSink?.upsertAgent(saved);
  return saved;
}

/** Deletes a custom agent together with its favorites entry and conversations. */
export function deleteCustomAgent(id: string) {
  write(KEYS.customAgents, getCustomAgents().filter(a => a.id !== id), { silent: true });
  write(KEYS.favorites, getFavorites().filter(f => f !== id), { silent: true });
  write(KEYS.recents, getRecentAgentIds().filter(r => r !== id), { silent: true });
  for (const conversation of readConversations().filter(c => c.agentId === id)) {
    window.localStorage.removeItem(KEYS.messages(conversation.id));
  }
  write(KEYS.conversations, readConversations().filter(c => c.agentId !== id));
  cloudSink?.deleteAgent(id);
}

let takenLegacyAgent: { agent: Agent | undefined } | null = null;

export function takeLegacySelectedAgent(): Agent | undefined {
  if (takenLegacyAgent) return takenLegacyAgent.agent;
  const legacy = read<Agent | null>(KEYS.legacySelectedAgent, null);
  if (!legacy) return undefined;
  window.localStorage.removeItem(KEYS.legacySelectedAgent);
  let agent: Agent | undefined;
  if (LEGACY_AGENT_IDS[legacy.id]) agent = getBuiltinAgent(legacy.id);
  else if (legacy.name && legacy.systemPrompt) {
    agent = saveCustomAgent({ ...legacy, id: legacy.id?.startsWith("custom-") ? legacy.id : newAgentId() });
  }
  takenLegacyAgent = { agent };
  return agent;
}

// ---- Favorites & recents ---------------------------------------------------------

export function getFavorites(): string[] {
  return read<string[]>(KEYS.favorites, []);
}

export function useFavorites(): string[] {
  return useStoreValue(getFavorites, []);
}

export function toggleFavorite(id: string): string[] {
  const current = getFavorites();
  const next = current.includes(id) ? current.filter(f => f !== id) : [...current, id];
  write(KEYS.favorites, next);
  cloudSink?.setFavorites(next);
  return next;
}

export function getRecentAgentIds(): string[] {
  return read<string[]>(KEYS.recents, []);
}

export function markAgentUsed(id: string) {
  write(KEYS.recents, [id, ...getRecentAgentIds().filter(r => r !== id)].slice(0, MAX_RECENTS), { silent: true });
}

// ---- Model preference ---------------------------------------------------------

export function getSavedModel(): string | undefined {
  const saved = read<string | undefined>(KEYS.selectedModel, undefined);
  return saved && saved.trim() ? saved : undefined;
}

export function useSavedModel(): string | undefined {
  return useStoreValue(getSavedModel, undefined);
}

export function saveModel(model: string) {
  if (!model.trim()) {
    if (typeof window !== "undefined") window.localStorage.removeItem(KEYS.selectedModel);
    notify();
    return;
  }
  write(KEYS.selectedModel, model);
}

// ---- Conversations --------------------------------------------------------------

let legacyMigrated = false;

function migrateLegacyHistory() {
  if (legacyMigrated || typeof window === "undefined") return;
  legacyMigrated = true;
  try {
    const legacyKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(KEYS.legacyHistoryPrefix)) legacyKeys.push(key);
    }
    if (!legacyKeys.length) return;
    const conversations = read<Conversation[]>(KEYS.conversations, []);
    for (const key of legacyKeys) {
      const messages = read<ChatMessage[]>(key, []);
      window.localStorage.removeItem(key);
      if (!messages.length) continue;
      const agentId = key.slice(KEYS.legacyHistoryPrefix.length);
      const now = new Date().toISOString();
      const firstUser = messages.find(m => m.role === "user");
      const conversation: Conversation = {
        id: newId("c"),
        agentId,
        title: firstUser ? titleFromText(firstUser.content) : "Earlier chat",
        createdAt: now,
        updatedAt: now,
      };
      conversations.push(conversation);
      window.localStorage.setItem(KEYS.messages(conversation.id), JSON.stringify(messages));
    }
    window.localStorage.setItem(KEYS.conversations, JSON.stringify(conversations));
  } catch (error) {
    console.warn("[agentStore] legacy history migration failed", error);
  }
}

function readConversations(): Conversation[] {
  migrateLegacyHistory();
  return read<Conversation[]>(KEYS.conversations, []);
}

/** Most recently updated first. */
export function listConversations(): Conversation[] {
  return [...readConversations()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function useConversations(): Conversation[] {
  return useStoreValue(listConversations, []);
}

export function getConversation(id: string): Conversation | undefined {
  return readConversations().find(c => c.id === id);
}

export function createConversation(input: {
  agentId: string;
  model?: string;
  title?: string;
  pendingPrompt?: string;
  pendingAttachments?: Attachment[];
  draft?: Conversation["draft"];
}): Conversation {
  const now = new Date().toISOString();
  const conversation: Conversation = {
    id: newId("c"),
    title: input.title ?? (input.pendingPrompt ? titleFromText(input.pendingPrompt) : "New chat"),
    createdAt: now,
    updatedAt: now,
    ...input,
  };
  write(KEYS.conversations, [conversation, ...readConversations()]);
  markAgentUsed(input.agentId);
  cloudSink?.upsertConversation(conversation);
  return conversation;
}

export function updateConversation(id: string, patch: Partial<Omit<Conversation, "id">>, { touch = false } = {}) {
  const all = readConversations();
  const index = all.findIndex(c => c.id === id);
  if (index === -1) return;
  const updated = { ...all[index], ...patch, ...(touch ? { updatedAt: new Date().toISOString() } : {}) };
  all[index] = updated;
  write(KEYS.conversations, all);
  cloudSink?.upsertConversation(updated);
}

export function deleteConversation(id: string) {
  window.localStorage.removeItem(KEYS.messages(id));
  write(KEYS.conversations, readConversations().filter(c => c.id !== id));
  cloudSink?.deleteConversation(id);
}

export function deleteAllConversations() {
  const all = readConversations();
  for (const conversation of all) {
    window.localStorage.removeItem(KEYS.messages(conversation.id));
    cloudSink?.deleteConversation(conversation.id);
  }
  write(KEYS.conversations, []);
}

export function loadMessages(conversationId: string): ChatMessage[] {
  return read<ChatMessage[]>(KEYS.messages(conversationId), []);
}

export function saveMessages(conversationId: string, messages: ChatMessage[]) {
  const trimmed = messages.slice(-MAX_MESSAGES_PER_CONVERSATION);
  write(KEYS.messages(conversationId), trimmed, { silent: true });
  const conv = getConversation(conversationId);
  if (conv) cloudSink?.upsertConversation(conv, trimmed);
}

/** Build a clean local snapshot for Cloud Sync (explicitly excludes API keys). */
export function getLocalSyncSnapshot(): SyncSnapshot {
  const conversations = readConversations();
  const messages: Record<string, ChatMessage[]> = {};
  for (const c of conversations) {
    messages[c.id] = loadMessages(c.id);
  }
  return {
    customAgents: getCustomAgents(),
    favorites: getFavorites(),
    conversations,
    messages,
  };
}

/** Hydrate browser storage from a merged cloud snapshot without triggering write-back loops. */
export function applySyncedSnapshot(snapshot: SyncSnapshot) {
  if (typeof window === "undefined") return;
  write(KEYS.customAgents, snapshot.customAgents, { silent: true });
  write(KEYS.favorites, snapshot.favorites, { silent: true });
  write(KEYS.conversations, snapshot.conversations, { silent: true });
  for (const conv of snapshot.conversations) {
    const msgs = snapshot.messages[conv.id];
    if (Array.isArray(msgs)) {
      write(KEYS.messages(conv.id), msgs.slice(-MAX_MESSAGES_PER_CONVERSATION), { silent: true });
    }
  }
  notify();
}

/** Short title from the first line of a message. */
export function titleFromText(text: string): string {
  const firstLine = text.replace(/```[\s\S]*?(```|$)/g, " ").split("\n").map(l => l.trim()).find(Boolean) ?? "";
  const clean = firstLine.replace(/[#*_>`]/g, "").trim();
  return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean || "New chat";
}

// ---- Backup & Export (excludes API keys for safety) -------------------------------

interface TonyChatBackup {
  v: 1;
  exportedAt: string;
  customAgents: Agent[];
  favorites: string[];
  conversations: Conversation[];
  messages: Record<string, ChatMessage[]>;
}

export function exportBackupData(): string {
  const conversations = readConversations();
  const messages: Record<string, ChatMessage[]> = {};
  for (const c of conversations) {
    messages[c.id] = loadMessages(c.id);
  }
  const backup: TonyChatBackup = {
    v: 1,
    exportedAt: new Date().toISOString(),
    customAgents: getCustomAgents(),
    favorites: getFavorites(),
    conversations,
    messages,
  };
  return JSON.stringify(backup, null, 2);
}

export function importBackupData(raw: string): { agents: number; conversations: number } {
  const parsed = JSON.parse(raw) as Partial<TonyChatBackup>;
  if (parsed.v !== 1) throw new Error("Unsupported backup format.");

  let agentsImported = 0;
  if (Array.isArray(parsed.customAgents)) {
    const existing = getCustomAgents();
    const byId = new Map(existing.map(a => [a.id, a]));
    for (const agent of parsed.customAgents) {
      if (agent && typeof agent.id === "string" && typeof agent.name === "string" && typeof agent.systemPrompt === "string") {
        byId.set(agent.id, { ...agent, custom: true, featured: false });
        agentsImported++;
      }
    }
    write(KEYS.customAgents, Array.from(byId.values()), { silent: true });
  }

  if (Array.isArray(parsed.favorites)) {
    const merged = Array.from(new Set([...getFavorites(), ...parsed.favorites.filter(f => typeof f === "string")]));
    write(KEYS.favorites, merged, { silent: true });
  }

  let convsImported = 0;
  if (Array.isArray(parsed.conversations)) {
    const existing = readConversations();
    const byId = new Map(existing.map(c => [c.id, c]));
    for (const c of parsed.conversations) {
      if (c && typeof c.id === "string" && typeof c.agentId === "string") {
        byId.set(c.id, c);
        const msgs = parsed.messages?.[c.id];
        if (Array.isArray(msgs)) saveMessages(c.id, msgs);
        convsImported++;
      }
    }
    write(KEYS.conversations, Array.from(byId.values()));
  } else {
    notify();
  }

  return { agents: agentsImported, conversations: convsImported };
}

// ---- Share links ------------------------------------------------------------------

interface SharedAgentPayload {
  v: 1;
  name: string;
  description: string;
  category: string;
  tags: string[];
  avatar: string;
  avatarBg?: string;
  systemPrompt: string;
  model?: string;
  starters?: string[];
  author: string;
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach(b => (binary += String.fromCharCode(b)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(encoded: string): string {
  const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, c => c.charCodeAt(0)));
}

const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i;

export function buildShareUrl(agent: Agent): string {
  const origin = window.location.origin;
  if (!agent.custom) return `${origin}/store?agent=${encodeURIComponent(agent.id)}`;
  const payload: SharedAgentPayload = {
    v: 1,
    name: agent.name,
    description: agent.description,
    category: agent.category,
    tags: agent.tags,
    avatar: agent.avatar,
    avatarBg: agent.avatarBg,
    systemPrompt: agent.systemPrompt,
    model: agent.model,
    starters: agent.starters,
    author: agent.author,
  };
  return `${origin}/store?share=${toBase64Url(JSON.stringify(payload))}`;
}

export function decodeSharedAgent(encoded: string): Agent | undefined {
  try {
    const p = JSON.parse(fromBase64Url(encoded)) as Partial<SharedAgentPayload>;
    if (p.v !== 1 || typeof p.name !== "string" || typeof p.systemPrompt !== "string") return undefined;
    const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
    return {
      id: newAgentId(),
      name: str(p.name, 60),
      description: str(p.description, 300),
      category: str(p.category, 40) || "General",
      tags: Array.isArray(p.tags) ? p.tags.filter(t => typeof t === "string").slice(0, 8) : [],
      avatar:
        typeof p.avatar === "string" && ((p.avatar.startsWith("/") && !p.avatar.startsWith("//")) || [...p.avatar].length <= 4)
          ? p.avatar
          : "🤖",
      avatarBg: typeof p.avatarBg === "string" && SAFE_COLOR.test(p.avatarBg) ? p.avatarBg : undefined,
      systemPrompt: str(p.systemPrompt, 20000),
      model: typeof p.model === "string" ? p.model : undefined,
      starters: Array.isArray(p.starters) ? p.starters.filter(s => typeof s === "string").slice(0, 4) : undefined,
      author: str(p.author, 60) || "Community",
      custom: true,
    };
  } catch {
    return undefined;
  }
}

// ---- Provider keys ("bring your own key") -------------------------------------------

export type KeyStorageMode = "local" | "session";

export interface ProviderKeyEntry {
  /** API key (may be empty for local Ollama or keyless Custom endpoints). */
  key?: string;
  /** How this credential was obtained ("oauth" for OpenRouter PKCE, "api-key" otherwise). */
  authMethod?: "api-key" | "oauth";
  /** Endpoint region for providers with several (see PROVIDERS[...].regions). */
  region?: string;
  /** Custom endpoint Base URL (for Ollama or Custom OpenAI-compatible provider). */
  baseURL?: string;
  /** When true, chat & key checks talk directly from the browser (Zero-Trust). */
  direct?: boolean;
  /** Models discovered from the provider API when the key was verified. */
  models?: ModelProviderConfig[];
  /** Custom model IDs manually added by the user. */
  customModels?: string[];
  verifiedAt?: string;
}

export type ProviderKeys = Partial<Record<ModelProvider, ProviderKeyEntry>>;

export function getKeyStorageMode(): KeyStorageMode {
  return read<KeyStorageMode>(KEYS.keyStorageMode, "local");
}

export function useKeyStorageMode(): KeyStorageMode {
  return useStoreValue(getKeyStorageMode, "local");
}

/** Switch key persistence between localStorage and sessionStorage, migrating existing keys. */
export function setKeyStorageMode(mode: KeyStorageMode) {
  if (typeof window === "undefined") return;
  const current = getProviderKeys();
  write(KEYS.keyStorageMode, mode, { silent: true });
  if (mode === "session") {
    write(KEYS.providerKeys, current, { silent: true, storage: "session" });
    window.localStorage.removeItem(KEYS.providerKeys);
  } else {
    write(KEYS.providerKeys, current, { silent: true, storage: "local" });
    window.sessionStorage.removeItem(KEYS.providerKeys);
  }
  notify();
}

export function getProviderKeys(): ProviderKeys {
  const local = read<ProviderKeys>(KEYS.providerKeys, {}, "local");
  const session = read<ProviderKeys>(KEYS.providerKeys, {}, "session");
  return { ...local, ...session };
}

export function useProviderKeys(): ProviderKeys {
  return useStoreValue(getProviderKeys, {});
}

export function setProviderKey(provider: ModelProvider, entry: ProviderKeyEntry | null) {
  const mode = getKeyStorageMode();
  const keys = { ...getProviderKeys() };
  if (entry) {
    keys[provider] = entry;
  } else {
    delete keys[provider];
    const saved = getSavedModel();
    if (saved && resolveModel(saved)?.config.modelProvider === provider && typeof window !== "undefined") {
      window.localStorage.removeItem(KEYS.selectedModel);
    }
  }
  if (typeof window !== "undefined") {
    const otherStore = mode === "session" ? window.localStorage : window.sessionStorage;
    otherStore.removeItem(KEYS.providerKeys);
  }
  write(KEYS.providerKeys, keys, { storage: mode });
}

export function isProviderEntryConfigured(provider: ModelProvider, entry?: ProviderKeyEntry): boolean {
  if (!entry) return false;
  const info = PROVIDERS[provider];
  if (!info.byok) return false;
  if (info.customBaseUrl) return Boolean(entry.baseURL?.trim());
  return Boolean(entry.key?.trim());
}

/** True when a provider should execute directly from the browser (Zero-Trust mode). */
export function shouldUseDirectMode(provider: ModelProvider): boolean {
  const entry = getProviderKeys()[provider];
  if (!isProviderEntryConfigured(provider, entry)) return false;
  const info = PROVIDERS[provider];
  if (entry?.direct !== undefined) return entry.direct;
  return Boolean(info.browserDirect);
}

/** Headers that send the visitor's own key/region/baseURL for one provider to the proxy. */
export function providerHeaders(provider: ModelProvider): Record<string, string> {
  const entry = getProviderKeys()[provider];
  if (!entry) return {};
  const headers: Record<string, string> = {};
  if (entry.key?.trim()) headers["X-Provider-Key"] = entry.key.trim();
  if (entry.region) headers["X-Provider-Region"] = entry.region;
  if (entry.baseURL?.trim() && PROVIDERS[provider].customBaseUrl) {
    headers["X-Provider-Base-Url"] = entry.baseURL.trim();
  }
  return headers;
}

// ---- Model catalog -------------------------------------------------------------------

export interface ModelCatalog {
  /** Built-in plus discovered/custom models, without duplicates. */
  models: ModelProviderConfig[];
  /** Discovered/custom models only (pass to resolveModel / pickAvailableModel as `extra`). */
  extraModels: ModelProviderConfig[];
  /** Providers usable now: configured on the server, or with the visitor's own key/endpoint. Null until loaded. */
  availability: ProviderAvailability | null;
  /** Providers configured with the visitor's own BYOK key/endpoint in this browser. */
  userAvailability: ProviderAvailability;
  /** Providers configured on the server. */
  serverAvailability: ProviderAvailability | null;
  loaded: boolean;
}

interface ServerCatalog {
  providers: ProviderAvailability;
  models: ModelProviderConfig[];
}

let serverCatalogCache: Promise<ServerCatalog | null> | null = null;
const serverCatalogListeners = new Set<() => void>();
const sessionUnhealthyServerProviders = new Set<ModelProvider>();

function loadServerCatalog(force = false): Promise<ServerCatalog | null> {
  if (force || !serverCatalogCache) {
    serverCatalogCache = fetch("/api/models", { cache: "no-store" })
      .then(res => (res.ok ? res.json() : null))
      .then(data => (data?.providers ? { providers: data.providers, models: Array.isArray(data.models) ? data.models : [] } : null))
      .catch(() => null);
  }
  return serverCatalogCache;
}

/** Remember in this browser session that a server-backed provider key failed (survives multi-isolate edge deployments). */
export function markServerProviderUnavailableInSession(provider: ModelProvider) {
  sessionUnhealthyServerProviders.add(provider);
  serverCatalogListeners.forEach(fn => fn());
}

/** Force re-fetching /api/models (e.g. after a server-side key fails health check). */
export function refreshServerCatalog() {
  loadServerCatalog(true).then(() => {
    serverCatalogListeners.forEach(fn => fn());
  });
}

export function useModelCatalog(): ModelCatalog {
  const keys = useProviderKeys();
  const [server, setServer] = useState<{ data: ServerCatalog | null; loaded: boolean; version: number }>({
    data: null,
    loaded: false,
    version: 0,
  });

  useEffect(() => {
    let cancelled = false;
    const sync = () => {
      loadServerCatalog().then(data => {
        if (!cancelled) setServer(prev => ({ data, loaded: true, version: prev.version + 1 }));
      });
    };
    sync();
    serverCatalogListeners.add(sync);
    return () => {
      cancelled = true;
      serverCatalogListeners.delete(sync);
    };
  }, []);

  return useMemo(() => {
    const extraModels: ModelProviderConfig[] = [];
    const seen = new Set(allModelConfigs.map(m => m.model));

    const userCustomModels: ModelProviderConfig[] = MODEL_PROVIDERS.flatMap(provider =>
      (keys[provider]?.customModels ?? [])
        .map(id => id.trim())
        .filter(Boolean)
        .map(apiModel => ({
          modelProvider: provider,
          model: modelRef(provider, apiModel),
          apiModel,
          label: apiModel,
          description: provider === "custom" ? "Custom endpoint model" : "Custom model ID",
          free: PROVIDERS[provider].pricing === "free",
          discovered: true,
          maxTokens: PROVIDERS[provider].maxTokens,
        })),
    );

    const candidates = [
      ...(server.data?.models ?? []),
      ...MODEL_PROVIDERS.flatMap(p => keys[p]?.models ?? []),
      ...userCustomModels,
    ];

    for (const model of candidates) {
      if (!seen.has(model.model)) {
        seen.add(model.model);
        extraModels.push(model);
      }
    }

    const userAvailability = Object.fromEntries(
      MODEL_PROVIDERS.map(p => [p, isProviderEntryConfigured(p, keys[p])]),
    ) as ProviderAvailability;

    const serverAvailability = server.data?.providers
      ? (Object.fromEntries(
          MODEL_PROVIDERS.map(p => [p, Boolean(server.data?.providers[p]) && !sessionUnhealthyServerProviders.has(p)]),
        ) as ProviderAvailability)
      : null;

    const availability = server.loaded
      ? (Object.fromEntries(
          MODEL_PROVIDERS.map(p => [p, Boolean(serverAvailability?.[p]) || userAvailability[p]]),
        ) as ProviderAvailability)
      : null;

    return { models: [...allModelConfigs, ...extraModels], extraModels, availability, userAvailability, serverAvailability, loaded: server.loaded };
  }, [keys, server]);
}

/** @deprecated use useModelCatalog(). */
export function useProviderAvailability(): { availability: ProviderAvailability | null; loaded: boolean } {
  const { availability, loaded } = useModelCatalog();
  return { availability, loaded };
}
