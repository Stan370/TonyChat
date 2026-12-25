import type { ArtifactKind } from "@/lib/artifacts";

export interface SharedArtifactPayload {
  v: 1;
  title: string;
  kind: ArtifactKind;
  code: string;
  agentId?: string;
  author?: string;
}

export interface EncodedArtifactResult {
  encoded: string;
  compressed: boolean;
  byteLength: number;
  tooLarge: boolean;
}

/** Upper bound for URL hash payloads so links remain reliable across browsers & messengers. */
export const MAX_SHARE_ENCODED_LENGTH = 60_000;
const MAX_RAW_CODE_LENGTH = 140_000;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...Array.from(chunk));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(encoded: string): Uint8Array {
  const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function readStreamBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function runTransformStream(
  stream: ReadableWritablePair<Uint8Array, BufferSource>,
  input: Uint8Array,
): Promise<Uint8Array | null> {
  try {
    // Start draining readable BEFORE writing to writable so Chromium's
    // TransformStream backpressure queue can never deadlock on close().
    const outputPromise = readStreamBytes(stream.readable);
    const writer = stream.writable.getWriter();
    const writePromise = writer.write(new Uint8Array(input)).then(() => writer.close());
    const [output] = await Promise.all([outputPromise, writePromise]);
    return output;
  } catch {
    return null;
  }
}

async function deflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  return runTransformStream(new CompressionStream("deflate-raw"), input);
}

async function inflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  return runTransformStream(new DecompressionStream("deflate-raw"), input);
}

/** Compress and base64url-encode an artifact payload for zero-database URL sharing. */
export async function encodeSharedArtifact(input: Omit<SharedArtifactPayload, "v">): Promise<EncodedArtifactResult> {
  const payload: SharedArtifactPayload = {
    v: 1,
    title: input.title.trim().slice(0, 80) || (input.kind === "svg" ? "SVG image" : "Web preview"),
    kind: input.kind === "svg" ? "svg" : "html",
    code: input.code.slice(0, MAX_RAW_CODE_LENGTH),
    ...(input.agentId ? { agentId: input.agentId.slice(0, 60) } : {}),
    ...(input.author ? { author: input.author.trim().slice(0, 60) } : {}),
  };

  const rawBytes = new TextEncoder().encode(JSON.stringify(payload));
  const compressedBytes = await deflateBytes(rawBytes);

  const useCompressed = Boolean(compressedBytes && compressedBytes.byteLength < rawBytes.byteLength);
  const body = useCompressed ? `z.${bytesToBase64Url(compressedBytes!)}` : `u.${bytesToBase64Url(rawBytes)}`;

  return {
    encoded: body,
    compressed: useCompressed,
    byteLength: rawBytes.byteLength,
    tooLarge: body.length > MAX_SHARE_ENCODED_LENGTH,
  };
}

/** Decode an encoded shared artifact payload from a URL hash (`#a=...`) or raw token. */
export async function decodeSharedArtifact(rawInput: string): Promise<SharedArtifactPayload | null> {
  try {
    let token = rawInput.trim();
    if (token.startsWith("#")) token = token.slice(1);
    if (token.startsWith("a=")) {
      token = new URLSearchParams(token).get("a") ?? token.slice(2);
    }
    if (!token || token.length > MAX_SHARE_ENCODED_LENGTH * 2) return null;

    let jsonBytes: Uint8Array | null = null;
    if (token.startsWith("z.")) {
      jsonBytes = await inflateBytes(base64UrlToBytes(token.slice(2)));
    } else if (token.startsWith("u.")) {
      jsonBytes = base64UrlToBytes(token.slice(2));
    } else {
      jsonBytes = base64UrlToBytes(token);
    }
    if (!jsonBytes) return null;

    const parsed = JSON.parse(new TextDecoder().decode(jsonBytes)) as Partial<SharedArtifactPayload>;
    if (parsed.v !== 1) return null;
    if (parsed.kind !== "html" && parsed.kind !== "svg") return null;
    if (typeof parsed.code !== "string" || !parsed.code.trim()) return null;

    return {
      v: 1,
      title: typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim().slice(0, 80) : parsed.kind === "svg" ? "SVG image" : "Web preview",
      kind: parsed.kind,
      code: parsed.code.slice(0, MAX_RAW_CODE_LENGTH),
      agentId: typeof parsed.agentId === "string" && parsed.agentId.trim() ? parsed.agentId.trim().slice(0, 60) : undefined,
      author: typeof parsed.author === "string" && parsed.author.trim() ? parsed.author.trim().slice(0, 60) : undefined,
    };
  } catch {
    return null;
  }
}

/** Build a complete zero-database share URL using the URL hash fragment (never sent to server logs). */
export async function buildArtifactShareUrl(
  input: Omit<SharedArtifactPayload, "v">,
  origin: string,
): Promise<{ url: string; tooLarge: boolean; compressed: boolean }> {
  const { encoded, tooLarge, compressed } = await encodeSharedArtifact(input);
  const cleanOrigin = origin.replace(/\/+$/, "");
  return {
    url: `${cleanOrigin}/artifact#a=${encoded}`,
    tooLarge,
    compressed,
  };
}
