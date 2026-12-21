"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, GitHub, Key, Shield } from "react-feather";
import JsonLd from "./components/JsonLd";
import ModelSelect from "./components/ModelSelect";
import AgentCard from "./components/agents/AgentCard";
import AgentPicker from "./components/agents/AgentPicker";
import Composer, { ComposerHandle } from "./components/chat/Composer";
import QuickKeyModal from "./components/settings/QuickKeyModal";
import UseCaseGallery from "./components/usecases/UseCaseGallery";
import { BUILTIN_AGENTS, getBuiltinAgent } from "@/lib/agents";
import { useAgents, useModelCatalog } from "@/lib/agentStore";
import { startChat } from "@/lib/startChat";
import { Agent, Attachment, MODEL_PROVIDERS } from "@/lib/types";

const QUICK_ACTIONS = [
  { emoji: "🎮", label: "Build a game", agentId: "game-builder", text: "Build a browser game where " },
  { emoji: "🌐", label: "Make a website", agentId: "web-builder", text: "Build a landing page for " },
  { emoji: "🐞", label: "Debug code", agentId: "code-mentor", text: "Help me find the bug in this code:\n\n" },
  { emoji: "✍️", label: "Write content", agentId: "content-writer", text: "Write a blog post about " },
  { emoji: "📊", label: "Analyze data", agentId: "data-analyst", text: "Analyze the attached data and tell me " },
  { emoji: "🧳", label: "Plan a trip", agentId: "travel-planner", text: "Plan a trip to " },
  { emoji: "🗣️", label: "Practice a language", agentId: "language-tutor", text: "Let's practice " },
];

export default function Home() {
  const router = useRouter();
  const agents = useAgents();
  const catalog = useModelCatalog();
  const { availability } = catalog;
  const [agent, setAgent] = useState<Agent>(BUILTIN_AGENTS[0]);
  const [model, setModel] = useState("");
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const composerRef = useRef<ComposerHandle>(null);

  const noProviders = availability !== null && !MODEL_PROVIDERS.some(p => availability[p]);
  const featuredAgents = agents.filter(a => a.featured).slice(0, 6);

  const submit = () => {
    if (noProviders) {
      setPendingSubmit(true);
      setShowKeyModal(true);
      return;
    }
    startChat(router.push, { agentId: agent.id, prompt: input, attachments, model: model || undefined });
  };

  const quickAction = (action: (typeof QUICK_ACTIONS)[number]) => {
    const next = getBuiltinAgent(action.agentId);
    flushSync(() => {
      if (next) setAgent(next);
      setInput(action.text);
    });
    composerRef.current?.focus();
  };

  return (
    <div className="h-full overflow-y-auto">
      <JsonLd />
      {/* Hero: overflow-hidden is strictly scoped to the decorative radial backdrop so popovers never clip. */}
      <section className="relative">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute inset-x-0 -top-40 h-[480px] bg-[radial-gradient(ellipse_at_top,rgb(var(--accent)/0.14),transparent_65%)]" />
        </div>
        <div className="relative mx-auto max-w-3xl px-4 pb-10 pt-[9vh] sm:px-6">
          <Link
            href="/usecases?cat=games"
            className="mx-auto mb-6 flex w-fit items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1 text-xs text-muted shadow-card backdrop-blur transition-colors hover:text-fg"
          >
            <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-accent-fg">NEW</span>
            Build &amp; play games right in chat · Zero-Trust BYOK
            <ArrowRight size={12} />
          </Link>
          <h1 className="text-center text-4xl font-semibold tracking-tight sm:text-5xl">What can I do for you?</h1>
          <p className="mx-auto mt-3 max-w-xl text-center text-muted">
            Bring your own key (free tiers supported). Run Claude 5.5, GPT-6, Gemini 4, DeepSeek, Groq, OpenRouter, or local Ollama with live interactive
            previews and zero database.
          </p>

          <div className="mt-8">
            <Composer
              ref={composerRef}
              size="hero"
              autoFocus
              value={input}
              onChange={setInput}
              onSubmit={submit}
              attachments={attachments}
              onAttachmentsChange={setAttachments}
              placeholder={agent.id === "game-builder" ? "Describe the game you want to play…" : `Ask ${agent.name} anything…`}
              toolbar={
                <>
                  <AgentPicker agents={agents} value={agent} onChange={setAgent} />
                  <ModelSelect value={model} onChange={setModel} catalog={catalog} autoLabel="Auto" autoHint="Auto model" />
                </>
              }
            />
          </div>

          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {QUICK_ACTIONS.map(action => (
              <button key={action.label} type="button" onClick={() => quickAction(action)} className="chip">
                <span aria-hidden>{action.emoji}</span>
                {action.label}
              </button>
            ))}
          </div>

          {noProviders && (
            <div className="mx-auto mt-6 flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-xs text-fg">
              <div className="flex items-start gap-2.5">
                <Shield size={16} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="font-semibold">Bring your own key — start free in 30 seconds</p>
                  <p className="mt-0.5 text-muted">
                    Google Gemini, OpenRouter &amp; Groq offer free API keys (no credit card). Keys stay in your browser and call providers directly.
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setShowKeyModal(true)} className="btn-primary shrink-0 px-3 py-1.5 text-xs">
                <Key size={13} /> Connect free key
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Use case gallery */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Use case gallery</h2>
            <p className="mt-1 text-sm text-muted">Play an example with no API key, run its prompt, or remix it into something new.</p>
          </div>
          <Link href="/usecases" className="hidden text-sm font-medium text-accent hover:underline sm:block">
            View all
          </Link>
        </div>
        <UseCaseGallery limit={8} showAllLink />
      </section>

      {/* Featured agents */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Featured agents</h2>
            <p className="mt-1 text-sm text-muted">Specialists with tuned instructions and a recommended model.</p>
          </div>
          <Link href="/store" className="text-sm font-medium text-accent hover:underline">
            Marketplace
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {featuredAgents.map(a => (
            <AgentCard key={a.id} agent={a} onOpen={() => router.push(`/store?agent=${encodeURIComponent(a.id)}`)} />
          ))}
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-xs text-subtle sm:flex-row sm:px-6">
          <span>© {new Date().getFullYear()} TonyChat · Open source under the MIT license · Zero-Trust BYOK</span>
          <nav className="flex items-center gap-4">
            <Link href="/store" className="hover:text-fg">
              Agents
            </Link>
            <Link href="/usecases" className="hover:text-fg">
              Use cases
            </Link>
            <Link href="/settings" className="hover:text-fg">
              API Keys
            </Link>
            <a href="https://github.com/Stan370/TonyChat" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-fg">
              <GitHub size={13} /> GitHub
            </a>
          </nav>
        </div>
      </footer>

      {showKeyModal && (
        <QuickKeyModal
          initialProvider="gemini"
          onClose={() => {
            setShowKeyModal(false);
            setPendingSubmit(false);
          }}
          onConnected={(provider, discovered) => {
            const first = discovered?.[0]?.model;
            const chosen = model || first || "";
            if (chosen) setModel(chosen);
            if (pendingSubmit && (input.trim() || attachments.length)) {
              setPendingSubmit(false);
              startChat(router.push, { agentId: agent.id, prompt: input, attachments, model: chosen || undefined });
            }
          }}
        />
      )}
    </div>
  );
}
