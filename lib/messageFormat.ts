// Shared (client + server) helpers to normalize chat history and format text/image attachments.
import { stripThinking } from "@/lib/thinking";
import type { Attachment, ChatMessage } from "@/lib/types";

export const MAX_MESSAGES = 60;
export const MAX_TOTAL_TEXT_CHARS = 200_000;
export const MAX_SYSTEM_CHARS = 20_000;
export const MAX_IMAGES_PER_MESSAGE = 4;
export const MAX_IMAGE_DATA_URL_CHARS = 6_000_000; // ~4.5 MB base64

const IMAGE_DATA_URL = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/;

export interface NormalizedImage {
  mimeType: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
  base64: string;
  dataUrl: string;
}

export interface NormalizedMessage {
  role: "user" | "assistant";
  text: string;
  images: NormalizedImage[];
}

/** Fence long enough that backticks inside a text file can't close it early. */
function fenceFor(content: string): string {
  const longestRun = (content.match(/`+/g) ?? []).reduce((max, run) => Math.max(max, run.length), 0);
  return "`".repeat(Math.max(3, longestRun + 1));
}

export function parseImageAttachment(att: Attachment): NormalizedImage | null {
  if (att.kind !== "image" || typeof att.content !== "string" || att.content.length > MAX_IMAGE_DATA_URL_CHARS) {
    return null;
  }
  const match = IMAGE_DATA_URL.exec(att.content.trim());
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = (rawMime === "image/jpg" ? "image/jpeg" : rawMime) as NormalizedImage["mimeType"];
  const base64 = match[2].replace(/\s+/g, "");
  return { mimeType, base64, dataUrl: `data:${mimeType};base64,${base64}` };
}

function splitAttachments(m: ChatMessage): { text: string; images: NormalizedImage[] } {
  const rawFiles = Array.isArray(m.attachments) ? m.attachments : [];
  const textBlocks: string[] = [];
  const images: NormalizedImage[] = [];

  for (const a of rawFiles) {
    if (!a || typeof a.content !== "string") continue;
    if (a.kind === "image") {
      if (images.length < MAX_IMAGES_PER_MESSAGE) {
        const parsed = parseImageAttachment(a);
        if (parsed) images.push(parsed);
      }
      continue;
    }
    const fence = fenceFor(a.content);
    const name = typeof a.name === "string" ? a.name.slice(0, 200) : "attachment";
    const language = typeof a.language === "string" ? a.language.replace(/[^\w+-]/g, "").slice(0, 20) : "";
    textBlocks.push(`Attached file: ${name}\n${fence}${language}\n${a.content}\n${fence}`);
  }

  const baseText = typeof m.content === "string" ? m.content : "";
  const combined = [baseText.trim() ? baseText : "", ...textBlocks].filter(Boolean).join("\n\n");
  return { text: combined, images };
}

/** Normalize raw chat messages into an alternating user/assistant history ending with a user turn. */
export function normalizeChatMessages(raw: ChatMessage[]): NormalizedMessage[] {
  const cleaned: NormalizedMessage[] = [];
  for (const m of raw) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || m.error) continue;
    const { text, images } =
      m.role === "assistant"
        ? { text: stripThinking(typeof m.content === "string" ? m.content : ""), images: [] as NormalizedImage[] }
        : splitAttachments(m);
    if (!text.trim() && !images.length) continue;

    const last = cleaned[cleaned.length - 1];
    if (last && last.role === m.role) {
      if (text.trim()) last.text = last.text ? `${last.text}\n\n${text}` : text;
      if (images.length) last.images = [...last.images, ...images].slice(0, MAX_IMAGES_PER_MESSAGE);
    } else {
      cleaned.push({ role: m.role, text, images });
    }
  }
  while (cleaned.length && cleaned[0].role !== "user") cleaned.shift();
  return cleaned.slice(-MAX_MESSAGES);
}

/** Build OpenAI-compatible message payloads, using multimodal content arrays when images are present. */
export function toOpenAIMessages(messages: NormalizedMessage[], systemPrompt?: string) {
  const result: Array<{
    role: "system" | "user" | "assistant";
    content: string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
  }> = [];
  if (systemPrompt) result.push({ role: "system", content: systemPrompt });
  for (const m of messages) {
    if (m.role === "user" && m.images.length > 0) {
      const parts: Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }> = [];
      if (m.text.trim()) parts.push({ type: "text", text: m.text });
      for (const img of m.images) {
        parts.push({ type: "image_url", image_url: { url: img.dataUrl } });
      }
      result.push({ role: "user", content: parts });
    } else {
      result.push({ role: m.role, content: m.text });
    }
  }
  return result;
}

/** Build Anthropic Messages API message payloads with optional base64 image blocks. */
export function toAnthropicMessages(messages: NormalizedMessage[]) {
  return messages.map(m => {
    if (m.role === "user" && m.images.length > 0) {
      const blocks: Array<
        | { type: "text"; text: string }
        | { type: "image"; source: { type: "base64"; media_type: NormalizedImage["mimeType"]; data: string } }
      > = [];
      for (const img of m.images) {
        blocks.push({
          type: "image",
          source: { type: "base64", media_type: img.mimeType, data: img.base64 },
        });
      }
      if (m.text.trim()) blocks.push({ type: "text", text: m.text });
      return { role: m.role, content: blocks };
    }
    return { role: m.role, content: m.text };
  });
}

/** Build Google Gemini generateContent contents payload with optional inlineData images. */
export function toGeminiContents(messages: NormalizedMessage[]) {
  return messages.map(m => {
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    for (const img of m.images) {
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
    }
    if (m.text.trim() || !parts.length) {
      parts.push({ text: m.text || "Describe the attached image." });
    }
    return {
      role: m.role === "assistant" ? ("model" as const) : ("user" as const),
      parts,
    };
  });
}
