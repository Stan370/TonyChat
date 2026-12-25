import { stripThinking } from "@/lib/thinking";

// Splits assistant Markdown into text and fenced-code segments, and detects
// "artifacts": complete HTML documents or SVG images that can be previewed live.

export type ArtifactKind = "html" | "svg";

export type Segment =
  | { type: "text"; text: string }
  | { type: "code"; lang: string; code: string; closed: boolean; artifact?: ArtifactKind };

export interface PreviewRuntimeError {
  kind: "error" | "unhandledrejection" | "console";
  message: string;
  line?: number;
  col?: number;
  stack?: string;
}

export const PREVIEW_ERROR_MESSAGE_TYPE = "tonychat:preview-error";

const OPEN_FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;

/** Parse fenced code blocks (CommonMark-style) so unfinished blocks can be detected while streaming. */
export function splitMarkdown(content: string): Segment[] {
  const segments: Segment[] = [];
  const lines = content.split("\n");
  let text: string[] = [];
  let code: string[] = [];
  let fence: { char: string; length: number; lang: string } | null = null;

  const flushText = () => {
    if (text.length) segments.push({ type: "text", text: text.join("\n") });
    text = [];
  };
  const pushCode = (closed: boolean) => {
    const body = code.join("\n");
    const lang = fence!.lang.toLowerCase();
    segments.push({ type: "code", lang, code: body, closed, artifact: artifactKind(lang, body) });
    code = [];
    fence = null;
  };

  for (const line of lines) {
    if (!fence) {
      const match = OPEN_FENCE.exec(line);
      if (match) {
        flushText();
        fence = { char: match[1][0], length: match[1].length, lang: match[2] ?? "" };
      } else {
        text.push(line);
      }
      continue;
    }
    const closing = new RegExp(`^ {0,3}\\${fence.char}{${fence.length},}\\s*$`);
    if (closing.test(line)) pushCode(true);
    else code.push(line);
  }
  if (fence) pushCode(false);
  else flushText();
  return segments;
}

/** Decide whether a code block should render as a live preview. */
export function artifactKind(lang: string, code: string): ArtifactKind | undefined {
  const start = code.trimStart().slice(0, 200).toLowerCase();
  if (lang === "svg" || (lang === "xml" && start.startsWith("<svg")) || (!lang && start.startsWith("<svg"))) return "svg";
  if (lang === "html" || lang === "htm") {
    // Small HTML snippets stay as code; full documents and larger pages become previews.
    if (start.startsWith("<!doctype html") || start.startsWith("<html") || code.length > 600 || code.includes("<script")) return "html";
    return undefined;
  }
  if (!lang && (start.startsWith("<!doctype html") || start.startsWith("<html"))) return "html";
  return undefined;
}

export function artifactTitle(code: string, kind: ArtifactKind): string {
  const title = /<title[^>]*>([^<]{1,80})<\/title>/i.exec(code)?.[1] ?? /<h1[^>]*>([^<]{1,80})<\/h1>/i.exec(code)?.[1];
  if (title?.trim()) return decodeEntities(title.trim());
  return kind === "svg" ? "SVG image" : "Web preview";
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** Wrap an SVG so it is centered and scaled inside the preview frame. */
export function svgDocument(svg: string): string {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:#fff}svg{max-width:100%;max-height:100%}</style></head><body>${svg}</body></html>`;
}

/**
 * Inject a single-line runtime error bridge into preview HTML so sandboxed
 * iframes (without allow-same-origin) can report JS exceptions, unhandled
 * rejections, and console.error calls back to the parent panel via postMessage.
 * Kept strictly single-line so user line numbers remain accurate.
 */
export function injectPreviewErrorBridge(html: string, channelId: string): string {
  const ch = JSON.stringify(channelId);
  const type = JSON.stringify(PREVIEW_ERROR_MESSAGE_TYPE);
  const bridge =
    `<script>(function(){var ch=${ch},tp=${type},n=0;` +
    `function send(k,m,l,c,s){if(n++>=12)return;try{parent.postMessage({type:tp,channelId:ch,kind:k,message:String(m||"Runtime error").slice(0,500),line:typeof l==="number"&&l>0?l:undefined,col:typeof c==="number"&&c>0?c:undefined,stack:s?String(s).slice(0,800):undefined},"*");}catch(_){}}` +
    `window.addEventListener("error",function(e){var er=e&&e.error;send("error",(er&&er.message)||e.message||"Runtime error",e&&e.lineno,e&&e.colno,er&&er.stack);});` +
    `window.addEventListener("unhandledrejection",function(e){var r=e&&e.reason;var m=r&&typeof r==="object"&&"message"in r?r.message:String(r||"Unhandled promise rejection");send("unhandledrejection",m,undefined,undefined,r&&r.stack);});` +
    `var oe=console.error;console.error=function(){try{var p=[];for(var i=0;i<arguments.length;i++){var a=arguments[i];p.push(a instanceof Error?(a.message||String(a)):typeof a==="object"&&a!==null?JSON.stringify(a):String(a));}if(p.length)send("console",p.join(" "));}catch(_){}if(oe)return oe.apply(console,arguments);};` +
    `})();</script>`;

  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, match => `${match}${bridge}`);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, match => `${match}<head>${bridge}</head>`);
  }
  if (/<!doctype[^>]*>/i.test(html)) {
    return html.replace(/<!doctype[^>]*>/i, match => `${match}${bridge}`);
  }
  return `${bridge}${html}`;
}

/** Build a clear follow-up prompt that feeds captured preview runtime errors back to the agent. */
export function formatArtifactFixPrompt(
  artifact: Pick<Artifact, "title" | "version" | "kind">,
  errors: PreviewRuntimeError[],
): string {
  const details = errors
    .slice(0, 5)
    .map((err, i) => {
      const loc = err.line ? ` (line ${err.line}${err.col ? `:${err.col}` : ""})` : "";
      const kindLabel = err.kind === "unhandledrejection" ? "Unhandled promise rejection" : err.kind === "console" ? "Console error" : "Runtime error";
      const stackLines = err.stack
        ? `\n  Stack: ${err.stack.split("\n").slice(0, 3).join(" | ").trim()}`
        : "";
      return `${i + 1}. [${kindLabel}${loc}] ${err.message}${stackLines}`;
    })
    .join("\n");

  const fileType = artifact.kind === "svg" ? "SVG" : "single-file HTML";
  return (
    `The live preview of "${artifact.title}" (v${artifact.version}) threw the following runtime error${errors.length === 1 ? "" : "s"}:\n\n` +
    `${details}\n\n` +
    `Please fix ${errors.length === 1 ? "this error" : "these errors"} and return the complete, working ${fileType} file without console errors.`
  );
}

export interface Artifact {
  /** `${messageIndex}:${blockIndex}` */
  key: string;
  messageIndex: number;
  kind: ArtifactKind;
  title: string;
  code: string;
  complete: boolean;
  /** 1-based version number of artifacts in this conversation. */
  version: number;
}

/** Find the most recent earlier artifact version suitable for one-click Undo. */
export function findUndoTarget(artifacts: Artifact[], currentKey: string): Artifact | undefined {
  const idx = artifacts.findIndex(a => a.key === currentKey);
  if (idx <= 0) return undefined;
  const current = artifacts[idx];
  for (let i = idx - 1; i >= 0; i--) {
    if (artifacts[i].complete && artifacts[i].code !== current.code) return artifacts[i];
  }
  return artifacts[idx - 1]?.complete ? artifacts[idx - 1] : undefined;
}

/** All artifacts in a conversation, oldest first. */
export function collectArtifacts(messages: { role: string; content: string }[]): Artifact[] {
  const artifacts: Artifact[] = [];
  messages.forEach((message, messageIndex) => {
    if (message.role !== "assistant") return;
    let block = 0;
    for (const segment of splitMarkdown(stripThinking(message.content))) {
      if (segment.type !== "code") continue;
      if (segment.artifact) {
        artifacts.push({
          key: `${messageIndex}:${block}`,
          messageIndex,
          kind: segment.artifact,
          title: artifactTitle(segment.code, segment.artifact),
          code: segment.code,
          complete: segment.closed,
          version: artifacts.length + 1,
        });
      }
      block++;
    }
  });
  return artifacts;
}
