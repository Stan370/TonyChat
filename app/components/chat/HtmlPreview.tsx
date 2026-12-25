"use client";

import { useEffect, useId, useMemo, useRef } from "react";
import { injectPreviewErrorBridge, PREVIEW_ERROR_MESSAGE_TYPE, type PreviewRuntimeError } from "@/lib/artifacts";

interface HtmlPreviewProps {
  html?: string;
  src?: string;
  title: string;
  className?: string;
  /** Receives JS runtime errors / unhandled rejections / console.error calls from inside the sandboxed iframe. */
  onRuntimeError?: (error: PreviewRuntimeError) => void;
}

/**
 * Sandboxed preview frame for generated or example HTML. Without
 * allow-same-origin the content runs in an opaque origin, so it cannot read
 * TonyChat's localStorage, cookies or DOM.
 */
export default function HtmlPreview({ html, src, title, className = "", onRuntimeError }: HtmlPreviewProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const channelId = useId();
  const callbackRef = useRef(onRuntimeError);
  callbackRef.current = onRuntimeError;
  const captureErrors = Boolean(onRuntimeError);

  const srcDoc = useMemo(() => {
    if (html === undefined) return undefined;
    return captureErrors ? injectPreviewErrorBridge(html, channelId) : html;
  }, [html, channelId, captureErrors]);

  useEffect(() => {
    if (!captureErrors) return;
    const handleMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type !== PREVIEW_ERROR_MESSAGE_TYPE || data.channelId !== channelId) return;
      const kind = data.kind === "unhandledrejection" || data.kind === "console" ? data.kind : "error";
      const message = typeof data.message === "string" && data.message.trim() ? data.message.trim().slice(0, 500) : "Runtime error";
      callbackRef.current?.({
        kind,
        message,
        line: typeof data.line === "number" && data.line > 0 ? data.line : undefined,
        col: typeof data.col === "number" && data.col > 0 ? data.col : undefined,
        stack: typeof data.stack === "string" ? data.stack.slice(0, 800) : undefined,
      });
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [channelId, captureErrors]);

  return (
    <iframe
      ref={iframeRef}
      title={title}
      src={html === undefined ? src : undefined}
      srcDoc={srcDoc}
      sandbox="allow-scripts allow-modals allow-pointer-lock"
      className={`h-full w-full border-0 bg-white ${className}`}
    />
  );
}
