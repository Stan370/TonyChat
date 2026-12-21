"use client";

import { useEffect, useId, useState } from "react";
import { Code, Eye } from "react-feather";
import CodeBlock from "./CodeBlock";
import CopyButton from "./CopyButton";

/** Lazy-loaded Mermaid diagram renderer with source code toggle and graceful fallback. */
export default function MermaidBlock({ code, closed }: { code: string; closed: boolean }) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"diagram" | "code">("diagram");

  useEffect(() => {
    if (!closed || !code.trim()) return;
    let cancelled = false;
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        const dark = document.documentElement.classList.contains("dark");
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: dark ? "dark" : "default",
        });
        const { svg: rendered } = await mermaid.render(`mmd-${reactId}-${Date.now()}`, code.trim());
        if (!cancelled) {
          setSvg(rendered);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setSvg(null);
          setError(err instanceof Error ? err.message : "Could not render Mermaid diagram.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, closed, reactId]);

  if (!closed || error || (!svg && view === "code")) {
    return <CodeBlock lang="mermaid" code={code} />;
  }

  return (
    <div className="not-prose my-3 overflow-hidden rounded-xl border border-line bg-canvas">
      <div className="flex items-center justify-between border-b border-line bg-elevated/60 px-3 py-1 text-xs text-muted">
        <span className="font-mono">mermaid</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setView(v => (v === "diagram" ? "code" : "diagram"))}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs hover:bg-surface hover:text-fg"
          >
            {view === "diagram" ? (
              <>
                <Code size={12} /> Source
              </>
            ) : (
              <>
                <Eye size={12} /> Diagram
              </>
            )}
          </button>
          <CopyButton text={code} showLabel />
        </div>
      </div>
      {view === "diagram" && svg ? (
        <div
          className="flex justify-center overflow-x-auto bg-surface p-4 [&>svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <pre className="overflow-x-auto px-4 py-3 text-[13px] leading-6">
          <code className="hljs font-mono">{code}</code>
        </pre>
      )}
    </div>
  );
}
