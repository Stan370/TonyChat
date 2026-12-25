"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { ArrowUp, FileText, Paperclip, Square, X } from "react-feather";
import type { Attachment } from "@/lib/types";

const MAX_TEXT_BYTES = 120_000;
const MAX_IMAGE_BYTES = 10_000_000;
const MAX_IMAGE_DIM = 1600;
const MAX_FILES = 4;
const ACCEPT =
  "image/png,image/jpeg,image/webp,image/gif,.txt,.md,.csv,.tsv,.json,.html,.htm,.css,.js,.jsx,.mjs,.ts,.tsx,.py,.sql,.yaml,.yml,.xml,.svg,.sh,.java,.go,.rs,.c,.cpp,.h,.rb,.php,.log";

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  htm: "html", html: "html", js: "javascript", mjs: "javascript", jsx: "jsx", ts: "typescript", tsx: "tsx",
  py: "python", md: "markdown", yml: "yaml", yaml: "yaml", sh: "bash", rs: "rust", rb: "ruby",
  csv: "csv", tsv: "tsv", json: "json", css: "css", sql: "sql", xml: "xml", svg: "svg", java: "java",
  go: "go", c: "c", cpp: "cpp", h: "c", php: "php", txt: "", log: "",
};

export function languageForFile(name: string): string {
  return LANGUAGE_BY_EXTENSION[name.split(".").pop()?.toLowerCase() ?? ""] ?? "";
}

/** Compress/resize images client-side so localStorage stays lean and multimodal calls are fast. */
async function readImageAsDataUrl(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read image."));
    reader.readAsDataURL(file);
  });

  if (file.type === "image/gif" && file.size < 1_500_000) {
    return { dataUrl: rawUrl, mimeType: "image/gif" };
  }

  return await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.width || 1, img.height || 1));
      if (scale === 1 && file.size < 500_000) {
        resolve({ dataUrl: rawUrl, mimeType: file.type || "image/png" });
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve({ dataUrl: rawUrl, mimeType: file.type || "image/png" });
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const outMime = file.type === "image/png" && file.size < 1_000_000 ? "image/png" : "image/jpeg";
      resolve({ dataUrl: canvas.toDataURL(outMime, 0.85), mimeType: outMime });
    };
    img.onerror = () => resolve({ dataUrl: rawUrl, mimeType: file.type || "image/png" });
    img.src = rawUrl;
  });
}

export interface ComposerHandle {
  focus: () => void;
}

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  streaming?: boolean;
  disabled?: boolean;
  placeholder?: string;
  attachments: Attachment[];
  onAttachmentsChange: (attachments: Attachment[]) => void;
  /** Controls shown at the bottom-left (agent picker, model picker, ...). */
  toolbar?: React.ReactNode;
  size?: "hero" | "default";
  autoFocus?: boolean;
}

/** Message composer shared by the home page and chat (supports text files + vision images). */
const Composer = forwardRef<ComposerHandle, ComposerProps>(function Composer(
  { value, onChange, onSubmit, onStop, streaming, disabled, placeholder, attachments, onAttachmentsChange, toolbar, size = "default", autoFocus },
  ref,
) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const hero = size === "hero";

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      },
    }),
    [],
  );

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, hero ? 260 : 220)}px`;
  }, [value, hero]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const addFiles = async (files: FileList | File[]) => {
    const next = [...attachments];
    for (const file of Array.from(files)) {
      if (next.length >= MAX_FILES) {
        setError(`You can attach up to ${MAX_FILES} files or images.`);
        break;
      }
      if (file.type.startsWith("image/") && ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
        if (file.size > MAX_IMAGE_BYTES) {
          setError(`${file.name} is larger than 10 MB.`);
          continue;
        }
        try {
          const { dataUrl, mimeType } = await readImageAsDataUrl(file);
          next.push({ name: file.name || "pasted-image.png", kind: "image", mimeType, content: dataUrl });
        } catch {
          setError(`Couldn't load image ${file.name}.`);
        }
        continue;
      }

      if (file.size > MAX_TEXT_BYTES) {
        setError(`${file.name} is larger than ${MAX_TEXT_BYTES / 1000} KB.`);
        continue;
      }
      const content = await file.text();
      if (content.includes("\u0000")) {
        setError(`${file.name} isn't a supported image or text file.`);
        continue;
      }
      next.push({ name: file.name, kind: "text", language: languageForFile(file.name), content });
    }
    onAttachmentsChange(next);
  };

  const canSend = !disabled && !streaming && (value.trim().length > 0 || attachments.length > 0);

  return (
    <div
      className={`relative rounded-3xl border bg-surface/90 backdrop-blur-xl transition-all duration-300 ${
        dragging
          ? "border-sky-500 ring-2 ring-sky-500/20"
          : "border-line/90 hover:border-fuchsia-400/50 hover:shadow-[0_8px_20px_-12px_rgba(99,102,241,0.28),0_4px_12px_-10px_rgba(236,72,153,0.20)]"
      } ${hero ? "shadow-composer" : "shadow-card"} focus-within:border-indigo-500/55 focus-within:ring-2 focus-within:ring-fuchsia-500/15`}
      onDragOver={e => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        addFiles(e.dataTransfer.files);
      }}
    >
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 px-3 pt-3">
          {attachments.map((file, index) =>
            file.kind === "image" ? (
              <div key={`${file.name}-${index}`} className="group relative h-16 w-16 overflow-hidden rounded-xl border border-line bg-elevated">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={file.content} alt={file.name} className="h-full w-full object-cover" />
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => onAttachmentsChange(attachments.filter((_, i) => i !== index))}
                  className="absolute right-1 top-1 rounded-full bg-black/65 p-0.5 text-white hover:bg-black"
                >
                  <X size={11} />
                </button>
              </div>
            ) : (
              <span key={`${file.name}-${index}`} className="inline-flex max-w-[16rem] items-center gap-2 rounded-xl border border-line bg-elevated py-1.5 pl-2.5 pr-1.5 text-xs">
                <FileText size={14} className="shrink-0 text-accent" />
                <span className="truncate font-medium">{file.name}</span>
                <span className="shrink-0 text-subtle">{(file.content.length / 1000).toFixed(1)} KB</span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => onAttachmentsChange(attachments.filter((_, i) => i !== index))}
                  className="rounded-md p-0.5 text-subtle hover:bg-surface hover:text-fg"
                >
                  <X size={12} />
                </button>
              </span>
            ),
          )}
        </div>
      )}

      <textarea
        ref={textareaRef}
        value={value}
        rows={hero ? 3 : 1}
        autoFocus={autoFocus}
        disabled={disabled}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (canSend) onSubmit();
          }
        }}
        onPaste={e => {
          if (e.clipboardData.files.length) {
            e.preventDefault();
            addFiles(e.clipboardData.files);
          }
        }}
        placeholder={placeholder}
        aria-label="Message"
        className={`block w-full resize-none bg-transparent px-4 text-fg placeholder:text-subtle focus:outline-none disabled:opacity-60 ${
          hero ? "pt-4 text-base" : "pt-3 text-[15px]"
        }`}
      />

      <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-1">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={disabled}
          className="btn-icon"
          aria-label="Attach an image or text file"
          title="Attach image (PNG/JPG/WebP) or text file (code, CSV, Markdown…)"
        >
          <Paperclip size={17} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={e => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">{toolbar}</div>
        {streaming ? (
          <button
            key="stop"
            type="button"
            onClick={onStop}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-fg text-surface transition-opacity hover:opacity-80"
            aria-label="Stop generating"
            title="Stop"
          >
            <Square size={14} fill="currentColor" />
          </button>
        ) : (
          <button
            key="send"
            type="button"
            onClick={onSubmit}
            disabled={!canSend}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-r from-indigo-600 via-fuchsia-500 to-sky-500 bg-[length:200%_200%] bg-left text-white shadow-card transition-all duration-300 hover:bg-right hover:shadow-lift disabled:bg-none disabled:bg-elevated disabled:text-subtle disabled:shadow-none"
            aria-label="Send message"
            title="Send (Enter)"
          >
            <ArrowUp size={18} />
          </button>
        )}
      </div>

      {error && <p className="absolute -bottom-6 left-4 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
});

export default Composer;
