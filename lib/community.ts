import type { Agent, UseCase, UseCaseCategory } from "@/lib/types";
import { slugify } from "@/lib/clipboard";

export const GITHUB_REPO_URL = "https://github.com/Stan370/TonyChat";
export const COMMUNITY_AGENTS_FILE_PATH = "data/community-agents.json";
export const COMMUNITY_USECASES_FILE_PATH = "data/community-usecases.json";
export const COMMUNITY_AGENTS_EDIT_URL = `${GITHUB_REPO_URL}/edit/main/${COMMUNITY_AGENTS_FILE_PATH}`;
export const COMMUNITY_USECASES_EDIT_URL = `${GITHUB_REPO_URL}/edit/main/${COMMUNITY_USECASES_FILE_PATH}`;

const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i;
const VALID_USECASE_CATEGORIES: ReadonlySet<UseCaseCategory> = new Set([
  "games",
  "websites",
  "coding",
  "writing",
  "learning",
  "business",
  "life",
]);

function safeHttpsUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function safeAvatar(value: unknown): string {
  if (typeof value !== "string") return "🤖";
  const trimmed = value.trim();
  if (!trimmed) return "🤖";
  if ((trimmed.startsWith("/") && !trimmed.startsWith("//")) || [...trimmed].length <= 4) return trimmed;
  return "🤖";
}

function cleanTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((t): t is string => typeof t === "string")
        .map(t => t.trim().toLowerCase().replace(/^#/, ""))
        .filter(Boolean),
    ),
  ).slice(0, 8);
}

/** Validate and normalize community-contributed agents loaded from data/community-agents.json. */
export function parseCommunityAgents(raw: unknown, reservedIds: ReadonlySet<string> = new Set()): Agent[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set(reservedIds);
  const result: Agent[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    const name = typeof rec.name === "string" ? rec.name.trim().slice(0, 60) : "";
    const systemPrompt = typeof rec.systemPrompt === "string" ? rec.systemPrompt.trim().slice(0, 20000) : "";
    if (!id || !/^[a-z0-9][a-z0-9-]{2,63}$/.test(id) || seen.has(id) || !name || !systemPrompt) continue;

    seen.add(id);
    result.push({
      id,
      name,
      description: typeof rec.description === "string" ? rec.description.trim().slice(0, 300) : "",
      avatar: safeAvatar(rec.avatar),
      avatarBg: typeof rec.avatarBg === "string" && SAFE_COLOR.test(rec.avatarBg) ? rec.avatarBg : undefined,
      category: typeof rec.category === "string" && rec.category.trim() ? rec.category.trim().slice(0, 40) : "General",
      tags: cleanTags(rec.tags),
      author: typeof rec.author === "string" && rec.author.trim() ? rec.author.trim().slice(0, 60) : "Community",
      authorUrl: safeHttpsUrl(rec.authorUrl),
      systemPrompt,
      model: typeof rec.model === "string" && rec.model.trim() ? rec.model.trim().slice(0, 120) : undefined,
      starters: Array.isArray(rec.starters)
        ? rec.starters.filter((s): s is string => typeof s === "string" && Boolean(s.trim())).map(s => s.trim().slice(0, 160)).slice(0, 4)
        : undefined,
      featured: false,
      community: true,
    });
  }
  return result;
}

function safeExampleAssetPath(value: unknown, ext: ".html" | ".jpg" | ".png" | ".webp"): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/examples/") || trimmed.includes("..")) return undefined;
  if (!trimmed.toLowerCase().endsWith(ext)) return undefined;
  return trimmed;
}

/** Validate and normalize community-contributed gallery demos loaded from data/community-usecases.json. */
export function parseCommunityUseCases(raw: unknown, reservedIds: ReadonlySet<string> = new Set()): UseCase[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set(reservedIds);
  const result: UseCase[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    const title = typeof rec.title === "string" ? rec.title.trim().slice(0, 80) : "";
    const prompt = typeof rec.prompt === "string" ? rec.prompt.trim().slice(0, 4000) : "";
    const category = typeof rec.category === "string" ? (rec.category.trim() as UseCaseCategory) : undefined;
    if (!id || !/^[a-z0-9][a-z0-9-]{2,63}$/.test(id) || seen.has(id) || !title || !prompt || !category || !VALID_USECASE_CATEGORIES.has(category)) {
      continue;
    }

    let demo: UseCase["demo"];
    if (rec.demo && typeof rec.demo === "object") {
      const d = rec.demo as Record<string, unknown>;
      const src = safeExampleAssetPath(d.src, ".html");
      const cover =
        safeExampleAssetPath(d.cover, ".jpg") ??
        safeExampleAssetPath(d.cover, ".png") ??
        safeExampleAssetPath(d.cover, ".webp");
      const remixPrompt = typeof d.remixPrompt === "string" ? d.remixPrompt.trim().slice(0, 1000) : "";
      if (src && cover) {
        demo = { src, cover, remixPrompt: remixPrompt || `Customize "${title}" to ` };
      }
    }

    seen.add(id);
    result.push({
      id,
      title,
      description: typeof rec.description === "string" ? rec.description.trim().slice(0, 240) : "",
      category,
      featured: Boolean(rec.featured && demo),
      emoji: safeAvatar(rec.emoji),
      agentId: typeof rec.agentId === "string" && rec.agentId.trim() ? rec.agentId.trim().slice(0, 64) : "web-builder",
      prompt,
      ...(demo ? { demo } : {}),
      community: true,
      author: typeof rec.author === "string" && rec.author.trim() ? rec.author.trim().slice(0, 60) : "Community",
      authorUrl: safeHttpsUrl(rec.authorUrl),
    });
  }
  return result;
}

export interface CommunityAgentDraft {
  name: string;
  description: string;
  category: string;
  tags: string[];
  avatar: string;
  avatarBg?: string;
  author: string;
  model?: string;
  systemPrompt: string;
  starters?: string[];
}

export interface CommunityUseCaseDraft {
  title: string;
  description: string;
  category: UseCaseCategory;
  emoji: string;
  agentId: string;
  author: string;
  prompt: string;
}

function normalizeHandle(author: string): { display: string; authorUrl?: string } {
  const trimmed = author.trim();
  if (!trimmed) return { display: "@your-github-handle" };
  const handle = trimmed.replace(/^@/, "");
  if (/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(handle)) {
    return { display: `@${handle}`, authorUrl: `https://github.com/${handle}` };
  }
  return { display: trimmed.slice(0, 60) };
}

/** Build a schema-ready JSON object to append to data/community-agents.json via GitHub PR. */
export function buildCommunityAgentEntry(draft: CommunityAgentDraft) {
  const { display, authorUrl } = normalizeHandle(draft.author);
  const slug = slugify(draft.name || "my-agent");
  const starters = (draft.starters ?? []).map(s => s.trim()).filter(Boolean).slice(0, 4);
  return {
    id: `community-${slug}`,
    name: draft.name.trim().slice(0, 60) || "My Agent",
    description: draft.description.trim().slice(0, 300),
    avatar: safeAvatar(draft.avatar),
    avatarBg: draft.avatarBg && SAFE_COLOR.test(draft.avatarBg) ? draft.avatarBg : "rgba(139, 92, 246, 0.18)",
    category: draft.category.trim().slice(0, 40) || "General",
    tags: cleanTags(draft.tags),
    author: display,
    ...(authorUrl ? { authorUrl } : {}),
    ...(draft.model?.trim() ? { model: draft.model.trim() } : {}),
    systemPrompt: draft.systemPrompt.trim(),
    ...(starters.length ? { starters } : {}),
  };
}

/** Build a schema-ready JSON object to append to data/community-usecases.json via GitHub PR. */
export function buildCommunityUseCaseEntry(draft: CommunityUseCaseDraft) {
  const { display, authorUrl } = normalizeHandle(draft.author);
  const slug = slugify(draft.title || "my-demo");
  return {
    id: `community-${slug}`,
    title: draft.title.trim().slice(0, 80) || "My Interactive Demo",
    description: draft.description.trim().slice(0, 240),
    category: VALID_USECASE_CATEGORIES.has(draft.category) ? draft.category : "websites",
    emoji: safeAvatar(draft.emoji),
    agentId: draft.agentId.trim() || "web-builder",
    author: display,
    ...(authorUrl ? { authorUrl } : {}),
    prompt: draft.prompt.trim(),
    demo: {
      src: `/examples/sites/${slug}.html`,
      cover: `/examples/covers/${slug}.jpg`,
      remixPrompt: `Customize "${draft.title.trim() || "this demo"}" by adding `,
    },
  };
}

/** Build a pre-filled GitHub Issue link for contributors who prefer submitting without Git. */
export function buildGitHubIssueSubmissionUrl(kind: "agent" | "usecase", title: string, jsonSnippet: string): string {
  const targetFile = kind === "agent" ? COMMUNITY_AGENTS_FILE_PATH : COMMUNITY_USECASES_FILE_PATH;
  const issueTitle = `[Community ${kind === "agent" ? "Agent" : "Use Case"}] ${title.trim() || "New submission"}`;
  const body = [
    `### Community ${kind === "agent" ? "Agent" : "Use Case"} Submission`,
    "",
    `Target catalog: \`${targetFile}\``,
    "",
    "```json",
    jsonSnippet,
    "```",
    "",
    "- [x] Works well with free-tier models (e.g. Gemini, OpenRouter :free, Groq, or Ollama)",
    "- [x] Contains no secrets or proprietary text; OK to publish under MIT License",
  ].join("\n");

  const params = new URLSearchParams({
    title: issueTitle,
    body,
    labels: "community-submission",
  });
  return `${GITHUB_REPO_URL}/issues/new?${params.toString()}`;
}
