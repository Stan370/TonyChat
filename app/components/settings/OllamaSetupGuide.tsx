"use client";

import { useState } from "react";
import { ExternalLink, Terminal } from "react-feather";
import CopyButton from "../chat/CopyButton";

type ShellTarget = "unix" | "windows";

const STEPS: Record<ShellTarget, { title: string; cmd: string }[]> = {
  unix: [
    { title: "1. Install Ollama", cmd: "curl -fsSL https://ollama.com/install.sh | sh" },
    { title: "2. Pull a model", cmd: "ollama pull llama3.2" },
    { title: "3. Allow browser CORS & start", cmd: 'OLLAMA_ORIGINS="*" ollama serve' },
  ],
  windows: [
    { title: "1. Install Ollama", cmd: "winget install Ollama.Ollama" },
    { title: "2. Pull a model", cmd: "ollama pull llama3.2" },
    { title: "3. Allow browser CORS & start", cmd: '$env:OLLAMA_ORIGINS="*"; ollama serve' },
  ],
};

/** Copy-ready 3-step local Ollama setup guide (macOS/Linux + Windows PowerShell). */
export default function OllamaSetupGuide() {
  const [os, setOs] = useState<ShellTarget>("unix");
  const steps = STEPS[os];
  const allCommands = steps.map(s => s.cmd).join("\n");

  return (
    <div className="mt-3 rounded-xl border border-line bg-canvas p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-fg">
          <Terminal size={13} className="text-accent" />
          <span>3-step local setup</span>
          <a
            href="https://ollama.com/download"
            target="_blank"
            rel="noreferrer"
            className="ml-1 inline-flex items-center gap-0.5 font-normal text-accent hover:underline"
          >
            ollama.com <ExternalLink size={10} />
          </a>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg bg-elevated p-0.5 text-[11px]" role="tablist" aria-label="Ollama command shell">
            <button
              type="button"
              role="tab"
              aria-selected={os === "unix"}
              onClick={() => setOs("unix")}
              className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                os === "unix" ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
              }`}
            >
              macOS / Linux
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={os === "windows"}
              onClick={() => setOs("windows")}
              className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                os === "windows" ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
              }`}
            >
              Windows
            </button>
          </div>
          <CopyButton text={allCommands} label="Copy all" showLabel className="border border-line bg-surface px-2 py-0.5" />
        </div>
      </div>

      <ol className="mt-2.5 space-y-1.5">
        {steps.map(step => (
          <li key={step.title} className="flex items-center gap-2 rounded-lg border border-line/70 bg-surface px-2.5 py-1.5">
            <span className="shrink-0 text-[11px] font-medium text-muted">{step.title}</span>
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[11.5px] text-fg">{step.cmd}</code>
            <CopyButton text={step.cmd} label={`Copy ${step.title}`} className="h-6 w-6 shrink-0" />
          </li>
        ))}
      </ol>
    </div>
  );
}
