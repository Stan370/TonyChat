"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Code,
  Download,
  Maximize2,
  Minimize2,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  Share2,
  Smartphone,
  Tool,
  X,
} from "react-feather";
import { Artifact, findUndoTarget, type PreviewRuntimeError, svgDocument } from "@/lib/artifacts";
import { downloadText, slugify } from "@/lib/clipboard";
import { highlightCode } from "@/lib/highlight";
import CopyButton from "./CopyButton";
import HtmlPreview from "./HtmlPreview";

export type ArtifactTab = "preview" | "code";
export type PreviewViewport = "desktop" | "mobile";

interface ArtifactPanelProps {
  artifacts: Artifact[];
  activeKey: string;
  onSelect: (key: string) => void;
  tab: ArtifactTab;
  onTabChange: (tab: ArtifactTab) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  onClose: () => void;
  /** True while the assistant is generating a response. */
  streaming?: boolean;
  /** Rollback / restore an earlier artifact version as the active working version. */
  onRestoreVersion?: (artifact: Artifact) => void;
  /** Send captured iframe runtime errors back to the chat to automatically repair the code. */
  onFixError?: (artifact: Artifact, errors: PreviewRuntimeError[]) => void;
  /** Share the active artifact via a compressed URL with a Remix button. */
  onShare?: (artifact: Artifact) => void;
  shareBusy?: boolean;
}

/** Live preview / source panel for HTML and SVG artifacts with version history, Undo, viewport toggle, error capture & share. */
export default function ArtifactPanel({
  artifacts,
  activeKey,
  onSelect,
  tab,
  onTabChange,
  expanded,
  onToggleExpanded,
  onClose,
  streaming = false,
  onRestoreVersion,
  onFixError,
  onShare,
  shareBusy = false,
}: ArtifactPanelProps) {
  const activeIndex = Math.max(
    0,
    artifacts.findIndex(a => a.key === activeKey),
  );
  const artifact = artifacts.find(a => a.key === activeKey) ?? artifacts[artifacts.length - 1];
  const latestArtifact = artifacts[artifacts.length - 1];
  const [reloadKey, setReloadKey] = useState(0);
  const [viewport, setViewport] = useState<PreviewViewport>("desktop");
  const [runtimeErrors, setRuntimeErrors] = useState<PreviewRuntimeError[]>([]);
  const [errorsExpanded, setErrorsExpanded] = useState(false);
  const codeRef = useRef<HTMLPreElement>(null);

  const highlighted = useMemo(
    () => (artifact?.complete ? highlightCode(artifact.code, artifact.kind === "svg" ? "xml" : "html") : null),
    [artifact?.complete, artifact?.code, artifact?.kind],
  );

  // Reset captured preview errors whenever the active artifact or reload counter changes.
  useEffect(() => {
    setRuntimeErrors([]);
    setErrorsExpanded(false);
  }, [artifact?.key, artifact?.code, reloadKey]);

  // Follow the code as it streams in.
  useEffect(() => {
    if (tab === "code" && artifact && !artifact.complete && codeRef.current) {
      codeRef.current.scrollTop = codeRef.current.scrollHeight;
    }
  }, [tab, artifact]);

  const handleRuntimeError = useCallback((err: PreviewRuntimeError) => {
    setRuntimeErrors(prev => {
      if (prev.some(e => e.message === err.message && e.line === err.line)) return prev;
      return [...prev, err].slice(-5);
    });
  }, []);

  if (!artifact) return null;

  const isLatest = artifact.key === latestArtifact?.key;
  const undoTarget = isLatest ? findUndoTarget(artifacts, artifact.key) : undefined;
  const prevArtifact = activeIndex > 0 ? artifacts[activeIndex - 1] : undefined;
  const nextArtifact = activeIndex < artifacts.length - 1 ? artifacts[activeIndex + 1] : undefined;
  const documentHtml = artifact.kind === "svg" ? svgDocument(artifact.code) : artifact.code;

  const tabClass = (t: ArtifactTab) =>
    `inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
      tab === t ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
    }`;

  const viewportClass = (v: PreviewViewport) =>
    `inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
      viewport === v ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
    }`;

  return (
    <section aria-label="Artifact preview" className="flex h-full min-w-0 flex-col bg-surface">
      <header className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-1">
          {artifacts.length > 1 ? (
            <>
              <button
                type="button"
                className="btn-icon h-7 w-7 shrink-0"
                disabled={!prevArtifact}
                onClick={() => prevArtifact && onSelect(prevArtifact.key)}
                aria-label="Previous version"
                title={prevArtifact ? `Previous (v${prevArtifact.version})` : "Oldest version"}
              >
                <ChevronLeft size={14} />
              </button>
              <select
                value={artifact.key}
                onChange={e => onSelect(e.target.value)}
                aria-label="Artifact version"
                className="min-w-0 max-w-full truncate rounded-lg bg-transparent py-0.5 text-sm font-semibold text-fg focus:outline-none"
              >
                {artifacts.map(a => (
                  <option key={a.key} value={a.key}>
                    v{a.version}/{artifacts.length} · {a.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-icon h-7 w-7 shrink-0"
                disabled={!nextArtifact}
                onClick={() => nextArtifact && onSelect(nextArtifact.key)}
                aria-label="Next version"
                title={nextArtifact ? `Next (v${nextArtifact.version})` : "Latest version"}
              >
                <ChevronRight size={14} />
              </button>
            </>
          ) : (
            <h2 className="truncate text-sm font-semibold">{artifact.title}</h2>
          )}
        </div>

        <div className="flex items-center gap-1">
          <div className="flex items-center rounded-xl bg-elevated p-0.5">
            <button type="button" className={tabClass("preview")} onClick={() => onTabChange("preview")}>
              <Play size={12} /> Preview
            </button>
            <button type="button" className={tabClass("code")} onClick={() => onTabChange("code")}>
              <Code size={12} /> Code
            </button>
          </div>

          {tab === "preview" && (
            <div className="hidden items-center rounded-lg bg-elevated p-0.5 sm:flex" role="group" aria-label="Preview viewport">
              <button
                type="button"
                className={viewportClass("desktop")}
                onClick={() => setViewport("desktop")}
                aria-pressed={viewport === "desktop"}
                aria-label="Desktop viewport"
                title="Desktop view"
              >
                <Monitor size={13} />
              </button>
              <button
                type="button"
                className={viewportClass("mobile")}
                onClick={() => setViewport("mobile")}
                aria-pressed={viewport === "mobile"}
                aria-label="Mobile viewport"
                title="Mobile view (390px)"
              >
                <Smartphone size={13} />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center">
          {undoTarget && onRestoreVersion && (
            <button
              type="button"
              className="btn-icon"
              disabled={streaming || !artifact.complete}
              onClick={() => onRestoreVersion(undoTarget)}
              aria-label={`Undo to v${undoTarget.version}`}
              title={`Undo to v${undoTarget.version}`}
            >
              <RotateCcw size={14} />
            </button>
          )}
          <button
            type="button"
            className="btn-icon"
            onClick={() => setReloadKey(k => k + 1)}
            aria-label="Reload preview"
            title="Reload preview"
            disabled={!artifact.complete}
          >
            <RefreshCw size={14} />
          </button>
          {onShare && (
            <button
              type="button"
              className="btn-icon"
              disabled={!artifact.complete || shareBusy}
              onClick={() => onShare(artifact)}
              aria-label="Share artifact link"
              title="Share link (with Remix)"
            >
              <Share2 size={14} />
            </button>
          )}
          <CopyButton text={artifact.code} label="Copy code" />
          <button
            type="button"
            className="btn-icon"
            disabled={!artifact.complete}
            onClick={() =>
              downloadText(
                `${slugify(artifact.title)}.${artifact.kind === "svg" ? "svg" : "html"}`,
                artifact.code,
                artifact.kind === "svg" ? "image/svg+xml" : "text/html",
              )
            }
            aria-label="Download file"
            title="Download"
          >
            <Download size={14} />
          </button>
          <button
            type="button"
            className="btn-icon hidden lg:inline-flex"
            onClick={onToggleExpanded}
            aria-label={expanded ? "Exit full width" : "Full width"}
            title={expanded ? "Exit full width" : "Full width"}
          >
            {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close preview" title="Close">
            <X size={16} />
          </button>
        </div>
      </header>

      {/* Banner when inspecting an older version so users can restore/rollback with 1 click */}
      {!isLatest && latestArtifact && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-200">
          <span>
            Viewing older version <b>v{artifact.version}</b> of {artifacts.length}
          </span>
          <div className="flex items-center gap-2">
            {onRestoreVersion && artifact.complete && (
              <button
                type="button"
                disabled={streaming}
                onClick={() => onRestoreVersion(artifact)}
                className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-fg hover:bg-accent/90 disabled:opacity-50"
              >
                <RotateCcw size={11} /> Restore v{artifact.version} as current
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelect(latestArtifact.key)}
              className="text-[11px] font-medium underline underline-offset-2 hover:opacity-80"
            >
              Jump to latest (v{latestArtifact.version})
            </button>
          </div>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="relative min-h-0 flex-1">
          {tab === "preview" ? (
            artifact.complete ? (
              viewport === "mobile" ? (
                <div className="flex h-full w-full flex-col items-center justify-center overflow-auto bg-canvas p-4">
                  <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-subtle">
                    <Smartphone size={11} /> Mobile preview · 390px
                  </div>
                  <div className="flex h-full max-h-[780px] w-[390px] max-w-full flex-col overflow-hidden rounded-[28px] border-[6px] border-fg/15 bg-white shadow-lift">
                    <HtmlPreview
                      key={`${artifact.key}-${reloadKey}`}
                      html={documentHtml}
                      title={artifact.title}
                      onRuntimeError={handleRuntimeError}
                    />
                  </div>
                </div>
              ) : (
                <HtmlPreview
                  key={`${artifact.key}-${reloadKey}`}
                  html={documentHtml}
                  title={artifact.title}
                  onRuntimeError={handleRuntimeError}
                />
              )
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 bg-canvas p-6 text-center">
                <RefreshCw size={22} className="animate-spin text-accent" />
                <p className="text-sm font-medium">Writing the code…</p>
                <p className="text-xs text-muted">{artifact.code.split("\n").length} lines so far. The preview starts as soon as the file is complete.</p>
                <button type="button" className="btn-secondary mt-1 text-xs" onClick={() => onTabChange("code")}>
                  Watch the code
                </button>
              </div>
            )
          ) : (
            <pre ref={codeRef} className="h-full overflow-auto bg-canvas px-4 py-3 text-[12.5px] leading-6">
              {highlighted ? (
                <code className="hljs font-mono" dangerouslySetInnerHTML={{ __html: highlighted }} />
              ) : (
                <code className="hljs font-mono">{artifact.code}</code>
              )}
            </pre>
          )}
        </div>

        {/* Captured runtime error bar with one-click "Fix this error" */}
        {tab === "preview" && runtimeErrors.length > 0 && (
          <div
            role="alert"
            className="shrink-0 border-t border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/70 dark:text-red-100"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setErrorsExpanded(e => !e)}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              >
                <AlertTriangle size={14} className="shrink-0 text-red-600 dark:text-red-400" />
                <span className="shrink-0 rounded bg-red-600/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300">
                  {runtimeErrors.length} {runtimeErrors.length === 1 ? "error" : "errors"}
                </span>
                <span className="truncate font-mono text-[11.5px]">
                  {runtimeErrors[runtimeErrors.length - 1].line ? `L${runtimeErrors[runtimeErrors.length - 1].line}: ` : ""}
                  {runtimeErrors[runtimeErrors.length - 1].message}
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-1.5">
                {onFixError && (
                  <button
                    type="button"
                    disabled={streaming}
                    onClick={() => onFixError(artifact, runtimeErrors)}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    <Tool size={11} /> Fix this error
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRuntimeErrors([])}
                  className="rounded-md p-1 text-red-700/80 hover:bg-red-500/15 dark:text-red-300"
                  aria-label="Dismiss preview errors"
                  title="Dismiss"
                >
                  <X size={13} />
                </button>
              </div>
            </div>
            {errorsExpanded && (
              <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto border-t border-red-200/80 pt-2 font-mono text-[11px] dark:border-red-900/50">
                {runtimeErrors.map((err, i) => (
                  <li key={`${err.message}-${i}`} className="break-words">
                    <span className="font-semibold uppercase text-red-700 dark:text-red-300">{err.kind}</span>
                    {err.line ? ` (line ${err.line}${err.col ? `:${err.col}` : ""})` : ""}: {err.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
