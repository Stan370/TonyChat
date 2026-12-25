"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, GitCommit, GitHub, Key, LogIn, Shield } from "react-feather";
import JsonLd from "./components/JsonLd";
import ModelSelect from "./components/ModelSelect";
import AgentCard from "./components/agents/AgentCard";
import AgentPicker from "./components/agents/AgentPicker";
import Composer, { ComposerHandle } from "./components/chat/Composer";
import QuickKeyModal from "./components/settings/QuickKeyModal";
import TrustModal, { getShortCommitSha } from "./components/settings/TrustModal";
import UseCaseGallery from "./components/usecases/UseCaseGallery";
import { BUILTIN_AGENTS, getBuiltinAgent } from "@/lib/agents";
import { getSavedModel, saveModel, useAgents, useModelCatalog, useSavedModel } from "@/lib/agentStore";
import { pickAvailableModel, pickProviderDefaultModel } from "@/lib/modelConfig";
import { startOpenRouterOAuth, takePendingOAuthDraft } from "@/lib/openrouterOAuth";
import { startChat } from "@/lib/startChat";
import { Agent, Attachment, MODEL_PROVIDERS, type ModelProvider } from "@/lib/types";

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
  const { availability, userAvailability, extraModels } = catalog;
  const savedModel = useSavedModel();
  const [agent, setAgent] = useState<Agent>(BUILTIN_AGENTS[0]);
  const [model, setModel] = useState("");
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [keyModalProvider, setKeyModalProvider] = useState<ModelProvider | null>(null);
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [showTrust, setShowTrust] = useState(false);
  const composerRef = useRef<ComposerHandle>(null);

  // Restore any composer draft preserved across an OpenRouter OAuth PKCE redirect.
  useEffect(() => {
    const draft = takePendingOAuthDraft();
    if (!draft) return;
    if (draft.agentId) {
      const matched = getBuiltinAgent(draft.agentId);
      if (matched) setAgent(matched);
    }
    if (draft.prompt) setInput(draft.prompt);
    const saved = getSavedModel();
    if (saved) setModel(saved);
    composerRef.current?.focus();
  }, []);

  const hasReadyProvider = Boolean(
    MODEL_PROVIDERS.some(p => userAvailability[p]) || (availability && MODEL_PROVIDERS.some(p => availability[p])),
  );
  const autoModel = useMemo(
    () =>
      hasReadyProvider
        ? pickAvailableModel([agent.model, savedModel], availability, extraModels, {
            userAvailability,
          })
        : undefined,
    [hasReadyProvider, agent.model, savedModel, availability, extraModels, userAvailability],
  );
  const noProviders = availability !== null && !MODEL_PROVIDERS.some(p => availability[p]);
  const featuredAgents = agents.filter(a => a.featured).slice(0, 6);
  const shortSha = getShortCommitSha();

  const handleModelChange = (next: string) => {
    setModel(next);
    if (next) saveModel(next);
  };

  const submit = () => {
    if (noProviders) {
      setPendingSubmit(true);
      setKeyModalProvider("openrouter");
      return;
    }
    startChat(router.push, { agentId: agent.id, prompt: input, attachments, model: model || undefined });
  };

  const handleOpenRouterOAuth = async () => {
    setOauthBusy(true);
    try {
      await startOpenRouterOAuth({
        returnTo: "/",
        draft: { agentId: agent.id, prompt: input },
      });
    } catch {
      setOauthBusy(false);
      setKeyModalProvider("openrouter");
    }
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
            Build &amp; play games right in chat · OAuth &amp; Zero-Trust BYOK
            <ArrowRight size={12} />
          </Link>
          <h1 className="text-center text-4xl font-semibold tracking-tight sm:text-5xl">What can I do for you?</h1>
          <p className="mx-auto mt-3 max-w-xl text-center text-muted">
            Bring your own key or sign in with OpenRouter OAuth (free models supported). Run Claude 5.5, GPT-6, Gemini 4, DeepSeek, Groq, or local Ollama
            with live interactive previews — zero database in guest mode (optional cloud sync; API keys stay local only).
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
                  <ModelSelect
                    value={model}
                    onChange={handleModelChange}
                    catalog={catalog}
                    autoLabel="Auto"
                    autoHint={autoModel ? "Auto" : "Auto model"}
                    autoModel={autoModel}
                  />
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

          {noProviders ? (
            <div className="mx-auto mt-6 max-w-2xl rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-xs text-fg">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <Shield size={16} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <p className="font-semibold">Start free in 1 click — no credit card, no master key needed</p>
                    <p className="mt-0.5 text-muted">
                      Use <b>OpenRouter OAuth</b> (set a $0 spending cap &amp; revoke anytime) or paste a free <b>Google Gemini</b> AI Studio key.
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenRouterOAuth}
                    disabled={oauthBusy}
                    className="btn-primary px-3 py-1.5 text-xs"
                  >
                    <LogIn size={13} /> {oauthBusy ? "Redirecting…" : "Continue with OpenRouter"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeyModalProvider("gemini")}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Key size={13} /> Gemini free key
                  </button>
                </div>
              </div>
              <div className="mt-2.5 flex items-center justify-end border-t border-emerald-500/15 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTrust(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-300"
                >
                  <Shield size={11} /> Worried about API key safety? Verify in DevTools or self-host →
                </button>
              </div>
            </div>
          ) : (
            <div className="mx-auto mt-6 flex max-w-2xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5 text-xs text-fg">
              <div className="flex items-center gap-2">
                <Shield size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="text-muted">
                  <b className="text-fg">Free models ready:</b> OpenRouter OAuth ($0 cap), Google Gemini, Groq &amp; local Ollama · Guest mode uses zero database.
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                {!MODEL_PROVIDERS.some(p => userAvailability[p]) && (
                  <button
                    type="button"
                    onClick={() => setKeyModalProvider("openrouter")}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    <Key size={11} /> Start free
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowTrust(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-300"
                >
                  Verify in DevTools →
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Interactive gallery */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Interactive gallery</h2>
            <p className="mt-1 text-sm text-muted">
              Try live dashboards, tools &amp; games with no API key — then rebuild or remix any of them.
            </p>
          </div>
          <Link href="/usecases" className="hidden text-sm font-medium text-accent hover:underline sm:block">
            Browse gallery
          </Link>
        </div>
        <UseCaseGallery limit={8} showAllLink />
      </section>

      {/* Featured agents */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Featured agents</h2>
            <p className="mt-1 text-sm text-muted">
              Specialists with tuned instructions &amp; prompt presets — recommended models auto-fallback to any free model you connect.
            </p>
          </div>
          <Link href="/store" className="text-sm font-medium text-accent hover:underline">
            All agents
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
          <div className="flex flex-wrap items-center gap-2">
            <span>© {new Date().getFullYear()} TonyChat · MIT License</span>
            {shortSha && (
              <span className="inline-flex items-center gap-1 rounded-md bg-elevated px-1.5 py-0.5 font-mono text-[11px]">
                <GitCommit size={11} /> {shortSha}
              </span>
            )}
          </div>
          <nav className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => setShowTrust(true)} className="inline-flex items-center gap-1 text-emerald-700 hover:underline dark:text-emerald-300">
              <Shield size={12} /> Verify privacy
            </button>
            <Link href="/store" className="hover:text-fg">
              Agents
            </Link>
            <Link href="/usecases" className="hover:text-fg">
              Gallery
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

      {keyModalProvider && (
        <QuickKeyModal
          initialProvider={keyModalProvider}
          returnTo="/"
          pendingDraft={{ agentId: agent.id, prompt: input }}
          onClose={() => {
            setKeyModalProvider(null);
            setPendingSubmit(false);
          }}
          onConnected={(connectedProvider, discovered) => {
            const preferred = pickProviderDefaultModel(connectedProvider, discovered, extraModels)?.model;
            const chosen = preferred || model || "";
            if (chosen) {
              saveModel(chosen);
              setModel(chosen);
            }
            if (pendingSubmit && (input.trim() || attachments.length)) {
              setPendingSubmit(false);
              startChat(router.push, { agentId: agent.id, prompt: input, attachments, model: chosen || undefined });
            }
          }}
        />
      )}

      {showTrust && <TrustModal onClose={() => setShowTrust(false)} />}
    </div>
  );
}
