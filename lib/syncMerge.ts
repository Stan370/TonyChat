// Pure, shared (client + server) merge & sanitization helpers for Cloud Sync.
// Guarantees API keys are never included in sync payloads and merges local + cloud
// state deterministically using updatedAt / last-write-wins.
import type { Agent, Attachment, ChatMessage, Conversation } from "@/lib/types";

export interface SyncSnapshot {
  customAgents: Agent[];
  favorites: string[];
  conversations: Conversation[];
  messages: Record<string, ChatMessage[]>;
}

const MAX_AGENTS = 100;
const MAX_FAVORITES = 200;
const MAX_CONVERSATIONS = 200;
const MAX_MESSAGES_PER_CONVERSATION = 300;
const MAX_MESSAGE_CONTENT_CHARS = 120_000;

function safeStr(v: unknown, max: number, fallback = ""): string {
  return typeof v === "string" ? v.slice(0, max) : fallback;
}

export function sanitizeAttachments(raw: unknown): Attachment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Attachment[] = [];
  for (const a of raw.slice(0, 6)) {
    if (!a || typeof a !== "object") continue;
    const item = a as Record<string, unknown>;
    if (typeof item.name !== "string" || typeof item.content !== "string") continue;
    const kind = item.kind === "image" ? "image" : "text";
    // Cap individual synced attachment payload size (<= 2MB for images, <= 120KB for text).
    if (kind === "image" && item.content.length > 2_500_000) continue;
    if (kind === "text" && item.content.length > 130_000) continue;
    out.push({
      name: item.name.slice(0, 200),
      kind,
      language: typeof item.language === "string" ? item.language.slice(0, 30) : undefined,
      mimeType: typeof item.mimeType === "string" ? item.mimeType.slice(0, 60) : undefined,
      content: item.content,
    });
  }
  return out.length ? out : undefined;
}

export function sanitizeAgent(raw: unknown): Agent | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Record<string, unknown>;
  const id = safeStr(a.id, 80).trim();
  const name = safeStr(a.name, 60).trim();
  const systemPrompt = safeStr(a.systemPrompt, 20_000).trim();
  if (!id || !name || !systemPrompt) return null;
  return {
    id,
    name,
    description: safeStr(a.description, 300),
    avatar: safeStr(a.avatar, 80) || "🤖",
    avatarBg: typeof a.avatarBg === "string" ? a.avatarBg.slice(0, 40) : undefined,
    category: safeStr(a.category, 40) || "General",
    tags: Array.isArray(a.tags) ? a.tags.filter(t => typeof t === "string").map(t => t.slice(0, 30)).slice(0, 8) : [],
    author: safeStr(a.author, 60) || "You",
    systemPrompt,
    model: typeof a.model === "string" && a.model.trim() ? a.model.slice(0, 140) : undefined,
    starters: Array.isArray(a.starters)
      ? a.starters.filter(s => typeof s === "string").map(s => s.slice(0, 200)).slice(0, 4)
      : undefined,
    custom: true,
    featured: false,
    createdAt: safeStr(a.createdAt, 40) || new Date().toISOString(),
  };
}

export function sanitizeConversation(raw: unknown): Conversation | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const id = safeStr(c.id, 80).trim();
  const agentId = safeStr(c.agentId, 80).trim();
  if (!id || !agentId) return null;
  const now = new Date().toISOString();
  return {
    id,
    agentId,
    title: safeStr(c.title, 120) || "New chat",
    model: typeof c.model === "string" && c.model.trim() ? c.model.slice(0, 140) : undefined,
    createdAt: safeStr(c.createdAt, 40) || now,
    updatedAt: safeStr(c.updatedAt, 40) || now,
  };
}

export function sanitizeMessage(raw: unknown): ChatMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (m.role !== "user" && m.role !== "assistant") return null;
  const content = safeStr(m.content, MAX_MESSAGE_CONTENT_CHARS);
  const attachments = sanitizeAttachments(m.attachments);
  if (!content && !attachments?.length) return null;
  return {
    role: m.role,
    content,
    attachments,
    model: typeof m.model === "string" ? m.model.slice(0, 140) : undefined,
    direct: typeof m.direct === "boolean" ? m.direct : undefined,
    error: typeof m.error === "boolean" ? m.error : undefined,
    createdAt: typeof m.createdAt === "string" ? m.createdAt.slice(0, 40) : undefined,
  };
}

/** Sanitize an untrusted sync snapshot; strictly drops any unknown fields (such as API keys). */
export function sanitizeSyncSnapshot(raw: unknown): SyncSnapshot {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const customAgents = (Array.isArray(obj.customAgents) ? obj.customAgents : [])
    .map(sanitizeAgent)
    .filter((a): a is Agent => Boolean(a))
    .slice(0, MAX_AGENTS);

  const favorites = Array.from(
    new Set(
      (Array.isArray(obj.favorites) ? obj.favorites : [])
        .filter((f): f is string => typeof f === "string" && f.trim().length > 0)
        .map(f => f.slice(0, 80)),
    ),
  ).slice(0, MAX_FAVORITES);

  const conversations = (Array.isArray(obj.conversations) ? obj.conversations : [])
    .map(sanitizeConversation)
    .filter((c): c is Conversation => Boolean(c))
    .slice(0, MAX_CONVERSATIONS);

  const rawMsgs = obj.messages && typeof obj.messages === "object" ? (obj.messages as Record<string, unknown>) : {};
  const messages: Record<string, ChatMessage[]> = {};
  for (const c of conversations) {
    const list = rawMsgs[c.id];
    if (Array.isArray(list)) {
      messages[c.id] = list
        .map(sanitizeMessage)
        .filter((m): m is ChatMessage => Boolean(m))
        .slice(-MAX_MESSAGES_PER_CONVERSATION);
    }
  }

  return { customAgents, favorites, conversations, messages };
}

/**
 * Merge a local browser snapshot with a cloud snapshot:
 * - Favorites: union
 * - Custom agents: union by id (cloud wins if already present, local adds new ones)
 * - Conversations & messages: union by id; newest `updatedAt` wins (ties keep longer message list)
 */
export function mergeSnapshots(local: SyncSnapshot, cloud: SyncSnapshot): SyncSnapshot {
  const favorites = Array.from(new Set([...cloud.favorites, ...local.favorites])).slice(0, MAX_FAVORITES);

  const agentMap = new Map<string, Agent>();
  for (const a of local.customAgents) agentMap.set(a.id, a);
  for (const a of cloud.customAgents) agentMap.set(a.id, a);

  const convMap = new Map<string, Conversation>();
  const msgMap: Record<string, ChatMessage[]> = {};

  for (const c of cloud.conversations) {
    convMap.set(c.id, c);
    msgMap[c.id] = cloud.messages[c.id] ?? [];
  }

  for (const c of local.conversations) {
    const existing = convMap.get(c.id);
    if (!existing) {
      convMap.set(c.id, c);
      msgMap[c.id] = local.messages[c.id] ?? [];
    } else {
      const cmp = c.updatedAt.localeCompare(existing.updatedAt);
      const localMsgs = local.messages[c.id] ?? [];
      const cloudMsgs = msgMap[c.id] ?? [];
      if (cmp > 0 || (cmp === 0 && localMsgs.length > cloudMsgs.length)) {
        convMap.set(c.id, c);
        msgMap[c.id] = localMsgs;
      }
    }
  }

  const conversations = Array.from(convMap.values())
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_CONVERSATIONS);

  const prunedMessages: Record<string, ChatMessage[]> = {};
  for (const c of conversations) {
    prunedMessages[c.id] = msgMap[c.id] ?? [];
  }

  return {
    customAgents: Array.from(agentMap.values()).slice(0, MAX_AGENTS),
    favorites,
    conversations,
    messages: prunedMessages,
  };
}
