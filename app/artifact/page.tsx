"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Code,
  Download,
  Monitor,
  Play,
  RefreshCw,
  Share2,
  Shield,
  Shuffle,
  Smartphone,
} from "react-feather";
import CopyButton from "../components/chat/CopyButton";
import HtmlPreview from "../components/chat/HtmlPreview";
import { svgDocument } from "@/lib/artifacts";
import { decodeSharedArtifact, type SharedArtifactPayload } from "@/lib/artifactShare";
import { copyText, downloadText, slugify } from "@/lib/clipboard";
import { highlightCode } from "@/lib/highlight";
import { remixArtifact } from "@/lib/startChat";

type ViewTab = "preview" | "code";
type ViewportMode = "desktop" | "mobile";

export default function SharedArtifactPage() {
  const router = useRouter();
  const [artifact, setArtifact] = useState<SharedArtifactPayload | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "invalid">("loading");
  const [tab, setTab] = useState<ViewTab>("preview");
  const [viewport, setViewport] = useState<ViewportMode>("desktop");
  const [reloadKey, setReloadKey] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    let active = true;
    const loadFromLocation = async () => {
      const raw =
        window.location.hash.length > 1
          ? window.location.hash
          : new URLSearchParams(window.location.search).get("a") ?? "";
      if (!raw) {
        if (active) setStatus("invalid");
        return;
      }
      const decoded = await decodeSharedArtifact(raw);
      if (!active) return;
      if (decoded) {
        setArtifact(decoded);
        setStatus("ready");
      } else {
        setStatus("invalid");
      }
    };
    loadFromLocation();
    window.addEventListener("hashchange", loadFromLocation);
    return () => {
      active = false;
      window.removeEventListener("hashchange", loadFromLocation);
    };
  }, []);

  const highlighted = useMemo(
    () => (artifact ? highlightCode(artifact.code, artifact.kind === "svg" ? "xml" : "html") : null),
    [artifact],
  );

  const handleCopyShareLink = async () => {
    if (await copyText(window.location.href)) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  if (status === "loading") {
    return (
      <div className="flex h-full items-center justify-center bg-canvas text-sm text-muted">
        <RefreshCw size={16} className="mr-2 animate-spin text-accent" /> Loading shared artifact…
      </div>
    );
  }

  if (status === "invalid" || !artifact) {
    return (
      <div className="flex h-full items-center justify-center bg-canvas p-6">
        <div className="card max-w-md p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <AlertTriangle size={22} />
          </div>
          <h1 className="mt-4 text-lg font-semibold">Shared artifact link is missing or damaged</h1>
          <p className="mt-1.5 text-sm text-muted">
            Shared TonyChat artifacts are compressed directly inside the URL hash with zero database — check that the full link was copied.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/usecases" className="btn-primary text-xs">
              Explore interactive gallery
            </Link>
            <Link href="/" className="btn-secondary text-xs">
              <ArrowLeft size={13} /> Back to TonyChat
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const documentHtml = artifact.kind === "svg" ? svgDocument(artifact.code) : artifact.code;
  const tabClass = (t: ViewTab) =>
    `inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
      tab === t ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
    }`;
  const viewportClass = (v: ViewportMode) =>
    `inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
      viewport === v ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
    }`;

  return (
    <div className="flex h-full flex-col bg-surface">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5 sm:px-4">
        <Link href="/" className="btn-icon shrink-0" aria-label="Back to TonyChat" title="Back to TonyChat">
          <ArrowLeft size={16} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-sm font-semibold sm:text-base">{artifact.title}</h1>
            <span className="hidden rounded-md bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent sm:inline">
              Shared {artifact.kind.toUpperCase()}
            </span>
          </div>
          <p className="flex items-center gap-1.5 truncate text-[11px] text-muted">
            <Shield size={11} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              Sandboxed live artifact{artifact.author ? ` · shared by ${artifact.author}` : ""} · zero server storage
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-xl bg-elevated p-0.5">
            <button type="button" className={tabClass("preview")} onClick={() => setTab("preview")}>
              <Play size={12} /> Preview
            </button>
            <button type="button" className={tabClass("code")} onClick={() => setTab("code")}>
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

          <button type="button" className="btn-icon" onClick={() => setReloadKey(k => k + 1)} aria-label="Reload preview" title="Reload">
            <RefreshCw size={14} />
          </button>
          <button
            type="button"
            className="btn-secondary hidden px-2.5 py-1.5 text-xs sm:inline-flex"
            onClick={handleCopyShareLink}
            title="Copy share link"
          >
            {copiedLink ? <Check size={13} className="text-emerald-600" /> : <Share2 size={13} />}
            {copiedLink ? "Link copied" : "Copy link"}
          </button>
          <CopyButton text={artifact.code} label="Copy source" />
          <button
            type="button"
            className="btn-icon"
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
            onClick={() => remixArtifact(router.push, artifact)}
            className="btn-primary px-3 py-1.5 text-xs"
          >
            <Shuffle size={13} /> Remix this
          </button>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        {tab === "preview" ? (
          viewport === "mobile" ? (
            <div className="flex h-full w-full flex-col items-center justify-center overflow-auto bg-canvas p-4">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-subtle">
                <Smartphone size={11} /> Mobile preview · 390px
              </div>
              <div className="flex h-full max-h-[800px] w-[390px] max-w-full flex-col overflow-hidden rounded-[28px] border-[6px] border-fg/15 bg-white shadow-lift">
                <HtmlPreview key={reloadKey} html={documentHtml} title={artifact.title} />
              </div>
            </div>
          ) : (
            <HtmlPreview key={reloadKey} html={documentHtml} title={artifact.title} />
          )
        ) : (
          <pre className="h-full overflow-auto bg-canvas px-4 py-3 text-[12.5px] leading-6">
            {highlighted ? (
              <code className="hljs font-mono" dangerouslySetInnerHTML={{ __html: highlighted }} />
            ) : (
              <code className="hljs font-mono">{artifact.code}</code>
            )}
          </pre>
        )}
      </div>
    </div>
  );
}
