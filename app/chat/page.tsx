"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, Code, Download, Edit, Key, Sidebar } from "react-feather";
import AgentAvatar from "../components/AgentAvatar";
import ModelSelect from "../components/ModelSelect";
import AgentDetailModal from "../components/agents/AgentDetailModal";
import ArtifactPanel, { ArtifactTab } from "../components/chat/ArtifactPanel";
import Composer, { ComposerHandle } from "../components/chat/Composer";
import ConversationList from "../components/chat/ConversationList";
import MessageItem from "../components/chat/MessageItem";
import QuickKeyModal from "../components/settings/QuickKeyModal";
import { BUILTIN_AGENTS } from "@/lib/agents";
import {
  buildShareUrl,
  createConversation,
  deleteConversation,
  findAgent,
  getConversation,
  getDefaultAgent,
  getProviderKeys,
  listConversations,
  loadMessages,
  markAgentUsed,
  markServerProviderUnavailableInSession,
  providerHeaders,
  refreshServerCatalog,
  saveMessages,
  saveModel,
  shouldUseDirectMode,
  takeLegacySelectedAgent,
  titleFromText,
  toggleFavorite,
  updateConversation,
  useAgents,
  useConversations,
  useFavorites,
  useModelCatalog,
  useSavedModel,
} from "@/lib/agentStore";
import { collectArtifacts, formatArtifactFixPrompt, type Artifact, type PreviewRuntimeError } from "@/lib/artifacts";
import { buildArtifactShareUrl } from "@/lib/artifactShare";
import { streamChatDirect } from "@/lib/browserDirect";
import { copyText, downloadText, slugify } from "@/lib/clipboard";
import { findModel, getFallbackModelSuggestions, pickAvailableModel, pickProviderDefaultModel, resolveModel } from "@/lib/modelConfig";
import { PROVIDERS, type ModelProvider } from "@/lib/providers";
import { Agent, Attachment, ChatMessage, MODEL_PROVIDERS } from "@/lib/types";

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="h-full bg-canvas" />}>
      <ChatApp />
    </Suspense>
  );
}

function replaceLast(messages: ChatMessage[], patch: Partial<ChatMessage>): ChatMessage[] {
  if (!messages.length) return messages;
  const copy = [...messages];
  copy[copy.length - 1] = { ...copy[copy.length - 1], ...patch };
  return copy;
}

function ChatApp() {
  const router = useRouter();
  const params = useSearchParams();
  const conversationParam = params.get("c");
  const agentParam = params.get("agent");

  const catalog = useModelCatalog();
  const { availability, userAvailability, loaded: availabilityLoaded, extraModels } = catalog;
  const savedModel = useSavedModel();
  const conversations = useConversations();
  const agents = useAgents();
  const favorites = useFavorites();
  const agentsById = useMemo(() => Object.fromEntries(agents.map(a => [a.id, a])), [agents]);

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [agent, setAgent] = useState<Agent>(BUILTIN_AGENTS[0]);
  const [conversationModel, setConversationModel] = useState<string | undefined>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [ready, setReady] = useState(false);
  const [listCollapsed, setListCollapsed] = useState(false);
  const [mobileListOpen, setMobileListOpen] = useState(false);
  const [panel, setPanel] = useState<{ key: string; tab: ArtifactTab } | null>(null);
  const [panelExpanded, setPanelExpanded] = useState(false);
  const [showAgentInfo, setShowAgentInfo] = useState(false);
  const [quickKeyProvider, setQuickKeyProvider] = useState<ModelProvider | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);

  const conversationIdRef = useRef<string | null>(null);
  const pendingSendRef = useRef<{ prompt: string; attachments?: Attachment[] } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const composerRef = useRef<ComposerHandle>(null);
  const seenArtifactsRef = useRef<Set<string>>(new Set());
  const artifactCompleteRef = useRef<Record<string, boolean>>({});

  // ---- Route → state ---------------------------------------------------------------
  useEffect(() => {
    if (conversationParam && conversationParam === conversationIdRef.current) return;

    abortRef.current?.abort();
    abortRef.current = null;
    generationRef.current += 1;
    setStreaming(false);
    setPanel(null);
    setPanelExpanded(false);
    setMobileListOpen(false);
    artifactCompleteRef.current = {};

    if (conversationParam) {
      const conversation = getConversation(conversationParam);
      if (!conversation) {
        router.replace("/chat");
        return;
      }
      const conversationAgent = findAgent(conversation.agentId) ?? getDefaultAgent();
      const stored = loadMessages(conversation.id);
      const storedArtifacts = collectArtifacts(stored);
      conversationIdRef.current = conversation.id;
      setConversationId(conversation.id);
      setAgent(conversationAgent);
      setConversationModel(conversation.model);
      setMessages(stored);
      seenArtifactsRef.current = new Set(storedArtifacts.map(a => a.key));
      setInput(conversation.draft?.text ?? "");
      setAttachments(conversation.draft?.attachments ?? []);
      // If opening a newly remixed artifact conversation, open its live preview immediately.
      if (conversation.draft && storedArtifacts.length > 0) {
        const lastArt = storedArtifacts[storedArtifacts.length - 1];
        setPanel({ key: lastArt.key, tab: lastArt.complete ? "preview" : "code" });
      }
      if (conversation.draft) updateConversation(conversation.id, { draft: undefined });
      if (conversation.pendingPrompt !== undefined || conversation.pendingAttachments) {
        pendingSendRef.current = { prompt: conversation.pendingPrompt ?? "", attachments: conversation.pendingAttachments };
        updateConversation(conversation.id, { pendingPrompt: undefined, pendingAttachments: undefined });
      }
      markAgentUsed(conversationAgent.id);
    } else {
      const requested = findAgent(agentParam) ?? takeLegacySelectedAgent();
      if (!requested) {
        const latest = listConversations()[0];
        if (latest) {
          router.replace(`/chat?c=${latest.id}`);
          return;
        }
      }
      conversationIdRef.current = null;
      setConversationId(null);
      setAgent(requested ?? getDefaultAgent());
      setConversationModel(undefined);
      setMessages([]);
      seenArtifactsRef.current = new Set();
      setInput("");
      setAttachments([]);
    }
    stickToBottomRef.current = true;
    setReady(true);
  }, [conversationParam, agentParam, router]);

  // Explicit choice for this chat > user's BYOK providers (agent rec > saved > default) > server providers.
  const modelId = useMemo(
    () =>
      pickAvailableModel([agent.model, ready ? savedModel : undefined], availability, extraModels, {
        explicitModel: conversationModel,
        userAvailability: ready ? userAvailability : null,
      }).model,
    [conversationModel, agent.model, savedModel, availability, userAvailability, ready, extraModels],
  );

  const handleModelChange = (model: string) => {
    setConversationModel(model);
    saveModel(model);
    if (conversationIdRef.current) updateConversation(conversationIdRef.current, { model });
  };

  // ---- Sending (Zero-Trust Direct Mode with graceful Proxy fallback) ---------------
  const send = async (text: string, files: Attachment[], baseHistory: ChatMessage[], overrideModel?: string) => {
    const content = text.trim();
    if ((!content && !files.length) || streaming) return;

    const effectiveModelId = overrideModel || modelId;

    let id = conversationIdRef.current;
    if (!id) {
      const conversation = createConversation({
        agentId: agent.id,
        model: overrideModel ?? conversationModel,
        title: titleFromText(content || files[0]?.name || agent.name),
      });
      id = conversation.id;
      conversationIdRef.current = id;
      setConversationId(id);
      router.replace(`/chat?c=${id}`);
    }

    const resolvedConfig = resolveModel(effectiveModelId, undefined, extraModels)?.config ?? findModel(effectiveModelId, extraModels);
    const provider = resolvedConfig?.modelProvider;
    const useDirect = Boolean(provider && resolvedConfig && shouldUseDirectMode(provider));

    const now = new Date().toISOString();
    const history: ChatMessage[] = [...baseHistory, { role: "user", content, attachments: files.length ? files : undefined, createdAt: now }];
    const placeholder: ChatMessage = { role: "assistant", content: "", model: effectiveModelId, direct: useDirect, createdAt: now };
    seenArtifactsRef.current = new Set(Array.from(seenArtifactsRef.current).filter(key => Number(key.split(":")[0]) < history.length));
    setMessages([...history, placeholder]);
    saveMessages(id, history);
    updateConversation(id, {}, { touch: true });
    setInput("");
    setAttachments([]);
    setStreaming(true);
    stickToBottomRef.current = true;

    const controller = new AbortController();
    abortRef.current = controller;
    const generation = generationRef.current;
    let received = "";
    let servedBy = effectiveModelId;
    let usedDirect = useDirect;
    let frame = 0;

    const scheduleFlush = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (generation === generationRef.current) {
          setMessages(prev => replaceLast(prev, { content: received, model: servedBy, direct: usedDirect }));
        }
      });
    };

    const runViaProxy = async () => {
      usedDirect = false;
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(provider ? providerHeaders(provider) : {}) },
        body: JSON.stringify({
          model: effectiveModelId,
          systemPrompt: agent.systemPrompt,
          messages: history.filter(m => !m.error).map(({ role, content, attachments }) => ({ role, content, attachments })),
        }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => null);
        if (data?.serverKeyUnavailable && (data?.provider || provider)) {
          markServerProviderUnavailableInSession((data.provider ?? provider) as ModelProvider);
        }
        if (response.status === 503 || response.status === 401) {
          refreshServerCatalog();
        }
        const err = new Error(data?.message ?? `Request failed with status ${response.status}.`) as Error & {
          errorProvider?: ModelProvider;
          status?: number;
        };
        err.status = response.status;
        if (data?.provider) err.errorProvider = data.provider;
        else if (provider && (response.status === 401 || response.status === 503)) err.errorProvider = provider;
        throw err;
      }
      servedBy = response.headers.get("X-Model") ?? effectiveModelId;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += decoder.decode(value, { stream: true });
        scheduleFlush();
      }
      received += decoder.decode();
    };

    let final: ChatMessage;
    try {
      if (useDirect && provider && resolvedConfig) {
        const entry = getProviderKeys()[provider];
        try {
          for await (const chunk of streamChatDirect({
            config: resolvedConfig,
            credentials: { provider, apiKey: entry?.key, baseURL: entry?.baseURL, region: entry?.region },
            systemPrompt: agent.systemPrompt,
            messages: history.filter(m => !m.error),
            signal: controller.signal,
          })) {
            received += chunk;
            scheduleFlush();
          }
        } catch (directError) {
          // If browser CORS/network blocks a non-localhost direct call before any token arrived, fall back to proxy.
          const isNetworkOrCors = directError instanceof TypeError;
          if (isNetworkOrCors && !received && provider !== "ollama" && !controller.signal.aborted) {
            await runViaProxy();
          } else {
            throw directError;
          }
        }
      } else {
        await runViaProxy();
      }

      final = { ...placeholder, content: received || "[The model returned an empty response.]", model: servedBy, direct: usedDirect };
    } catch (error) {
      const errObj = error as { errorProvider?: ModelProvider; status?: number };
      const errorStatus = typeof errObj?.status === "number" ? errObj.status : undefined;
      const errorProvider =
        errObj.errorProvider ??
        (provider && (errorStatus === 401 || errorStatus === 403 || /key|401|403|not configured/i.test(String(error))) ? provider : undefined);
      final = controller.signal.aborted
        ? { ...placeholder, content: received ? `${received}\n\n[Stopped]` : "[Stopped]", model: servedBy, direct: usedDirect }
        : {
            ...placeholder,
            content: error instanceof Error ? error.message : "Something went wrong.",
            error: true,
            errorStatus,
            errorProvider,
            model: servedBy,
            direct: usedDirect,
          };
    }
    if (frame) cancelAnimationFrame(frame);

    saveMessages(id, [...history, final]);
    updateConversation(id, {}, { touch: true });
    if (generation === generationRef.current) {
      setMessages([...history, final]);
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    if (!ready || !availabilityLoaded || streaming || !pendingSendRef.current) return;
    const pending = pendingSendRef.current;
    pendingSendRef.current = null;
    sendRef.current(pending.prompt, pending.attachments ?? [], messages);
  }, [ready, availabilityLoaded, streaming, messages]);

  const submit = () => send(input, attachments, messages);

  const regenerate = () => {
    const lastUserIndex = messages.map(m => m.role).lastIndexOf("user");
    if (lastUserIndex === -1) return;
    const lastUser = messages[lastUserIndex];
    send(lastUser.content, lastUser.attachments ?? [], messages.slice(0, lastUserIndex));
  };

  const switchModelAndRetry = (nextModel: string) => {
    handleModelChange(nextModel);
    const lastUserIndex = messages.map(m => m.role).lastIndexOf("user");
    if (lastUserIndex === -1) return;
    const lastUser = messages[lastUserIndex];
    const nextLabel = findModel(nextModel, extraModels)?.label ?? nextModel;
    setToast(`Switched to ${nextLabel}`);
    send(lastUser.content, lastUser.attachments ?? [], messages.slice(0, lastUserIndex), nextModel);
  };

  const restoreArtifactVersion = (target: Artifact) => {
    if (streaming) return;
    const id = conversationIdRef.current;
    if (!id) return;
    const now = new Date().toISOString();
    const fenceLang = target.kind === "svg" ? "svg" : "html";
    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: "user", content: `Rollback "${target.title}" to v${target.version}.`, createdAt: now },
      {
        role: "assistant",
        content:
          `Restored **${target.title}** from v${target.version} as the active working version.\n\n` +
          `\`\`\`${fenceLang}\n${target.code}\n\`\`\``,
        createdAt: now,
      },
    ];
    const nextArtifacts = collectArtifacts(nextMessages);
    const restored = nextArtifacts[nextArtifacts.length - 1];
    seenArtifactsRef.current = new Set(nextArtifacts.map(a => a.key));
    saveMessages(id, nextMessages);
    updateConversation(id, {}, { touch: true });
    setMessages(nextMessages);
    if (restored) setPanel({ key: restored.key, tab: "preview" });
    setToast(`Restored v${target.version} as current (v${restored?.version ?? target.version})`);
  };

  const fixArtifactError = (target: Artifact, errors: PreviewRuntimeError[]) => {
    if (streaming || !errors.length) return;
    const prompt = formatArtifactFixPrompt(target, errors);
    send(prompt, [], messages);
  };

  const shareArtifact = async (target: Artifact) => {
    if (!target.complete || shareBusy) return;
    setShareBusy(true);
    try {
      const { url, tooLarge } = await buildArtifactShareUrl(
        {
          title: target.title,
          kind: target.kind,
          code: target.code,
          agentId: agent.id,
        },
        window.location.origin,
      );
      if (tooLarge) {
        setToast("Artifact is too large for a URL — use Download instead");
        return;
      }
      const ok = await copyText(url);
      setToast(ok ? "Shareable artifact link copied (includes Remix)" : "Couldn't copy share link");
    } catch {
      setToast("Couldn't build share link");
    } finally {
      setShareBusy(false);
    }
  };

  const editUserMessage = (index: number, nextContent: string) => {
    const original = messages[index];
    if (!original || original.role !== "user") return;
    send(nextContent, original.attachments ?? [], messages.slice(0, index));
  };

  const exportMarkdown = () => {
    if (!messages.length) return;
    const title = currentConversation?.title ?? agent.name;
    const lines = [`# ${title}`, "", `_Agent: ${agent.name}_`, ""];
    for (const m of messages) {
      if (m.error) continue;
      lines.push(`## ${m.role === "user" ? "User" : agent.name}`, "", m.content, "");
    }
    downloadText(`${slugify(title)}.md`, lines.join("\n"), "text/markdown");
    setToast("Exported chat as Markdown");
  };

  const newChat = useCallback(() => {
    router.push(`/chat?agent=${encodeURIComponent(agent.id)}`);
  }, [router, agent.id]);

  const startWithPrompt = (prompt?: string) => {
    setShowAgentInfo(false);
    if (!prompt) return newChat();
    if (!messages.length) return send(prompt, [], []);
    const conversation = createConversation({ agentId: agent.id, pendingPrompt: prompt });
    router.push(`/chat?c=${conversation.id}`);
  };

  // ---- Artifacts ----------------------------------------------------------------------
  const artifacts = useMemo(() => collectArtifacts(messages), [messages]);
  const artifactsByKey = useMemo(() => Object.fromEntries(artifacts.map(a => [a.key, a])), [artifacts]);
  const activeArtifact = panel ? artifactsByKey[panel.key] : undefined;

  useEffect(() => {
    if (!streaming) return;
    for (const artifact of artifacts) {
      if (!seenArtifactsRef.current.has(artifact.key)) {
        seenArtifactsRef.current.add(artifact.key);
        setPanel({ key: artifact.key, tab: artifact.complete ? "preview" : "code" });
      }
    }
  }, [artifacts, streaming]);

  useEffect(() => {
    if (!activeArtifact) return;
    const wasComplete = artifactCompleteRef.current[activeArtifact.key];
    if (activeArtifact.complete && wasComplete === false) {
      setPanel(p => (p && p.key === activeArtifact.key ? { ...p, tab: "preview" } : p));
    }
    artifactCompleteRef.current[activeArtifact.key] = activeArtifact.complete;
  }, [activeArtifact]);

  const openArtifact = (key: string) => setPanel(p => (p?.key === key ? null : { key, tab: artifactsByKey[key]?.complete ? "preview" : "code" }));

  // ---- Scrolling ------------------------------------------------------------------------
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stickToBottomRef.current = nearBottom;
    setAtBottom(nearBottom);
  };

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    stickToBottomRef.current = true;
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const noProviders = availability !== null && !MODEL_PROVIDERS.some(p => availability[p]);
  const currentConversation = conversations.find(c => c.id === conversationId);
  const model = findModel(modelId, extraModels);
  const lastMessage = messages[messages.length - 1];
  const fallbackSuggestions = useMemo(
    () =>
      lastMessage?.error
        ? getFallbackModelSuggestions(lastMessage.model ?? modelId, catalog, 3)
        : { models: [], connectProviders: [] },
    [lastMessage?.error, lastMessage?.model, modelId, catalog],
  );

  const conversationList = (onClose?: () => void) => (
    <ConversationList
      conversations={conversations}
      agentsById={agentsById}
      activeId={conversationId}
      onNew={() => {
        setMobileListOpen(false);
        newChat();
      }}
      onDelete={id => {
        deleteConversation(id);
        if (id === conversationIdRef.current) {
          conversationIdRef.current = null;
          router.replace(`/chat?agent=${encodeURIComponent(agent.id)}`);
        }
      }}
      onRename={(id, title) => updateConversation(id, { title })}
      onNavigate={() => setMobileListOpen(false)}
      onClose={onClose}
    />
  );

  return (
    <div className="flex h-full">
      {/* Conversation list */}
      <aside className={`hidden w-64 shrink-0 border-r border-line/80 bg-surface/75 backdrop-blur-xl ${listCollapsed ? "" : "lg:block"}`}>{conversationList()}</aside>
      {mobileListOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40 animate-fade-in" onClick={() => setMobileListOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-line bg-surface shadow-lift animate-slide-up">
            {conversationList(() => setMobileListOpen(false))}
          </aside>
        </div>
      )}

      {/* Chat column */}
      <section className={`relative flex min-w-0 flex-1 flex-col ${panel && panelExpanded ? "lg:hidden" : ""}`}>
        <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-line bg-surface/80 px-2 backdrop-blur sm:px-3">
          <button
            type="button"
            className="btn-icon"
            onClick={() => (window.matchMedia("(min-width: 1024px)").matches ? setListCollapsed(c => !c) : setMobileListOpen(true))}
            aria-label="Toggle chat list"
            title="Chat list"
          >
            <Sidebar size={17} />
          </button>
          <button
            type="button"
            onClick={() => setShowAgentInfo(true)}
            className="flex min-w-0 items-center gap-2 rounded-xl px-1.5 py-1 text-left hover:bg-elevated"
            title="Agent details"
          >
            <AgentAvatar avatar={agent.avatar} name={agent.name} background={agent.avatarBg} size={30} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{agent.name}</span>
              <span className="block max-w-[40vw] truncate text-xs text-muted">{currentConversation?.title ?? agent.description}</span>
            </span>
          </button>
          <div className="ml-auto flex items-center gap-1">
            <ModelSelect value={modelId} onChange={handleModelChange} catalog={catalog} align="right" className="hidden sm:block" />
            {messages.length > 0 && (
              <button type="button" className="btn-icon" onClick={exportMarkdown} aria-label="Export chat as Markdown" title="Export Markdown">
                <Download size={16} />
              </button>
            )}
            {artifacts.length > 0 && (
              <button
                type="button"
                className={`btn-icon ${panel ? "bg-accent-soft text-accent" : ""}`}
                onClick={() => (panel ? setPanel(null) : openArtifact(artifacts[artifacts.length - 1].key))}
                aria-label={panel ? "Hide preview" : "Show preview"}
                title={panel ? "Hide preview" : "Show preview"}
              >
                <Code size={17} />
              </button>
            )}
            <button type="button" className="btn-icon" onClick={newChat} aria-label="New chat" title="New chat">
              <Edit size={17} />
            </button>
          </div>
        </header>

        {noProviders && (
          <div className="flex flex-wrap items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <span>No provider is connected yet (1-click OpenRouter OAuth or free Gemini key).</span>
            <button
              type="button"
              onClick={() => setQuickKeyProvider("openrouter")}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
            >
              <Key size={12} /> Connect free provider
            </button>
          </div>
        )}

        <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl space-y-6 px-4 py-6">
            {ready && messages.length === 0 && (
              <div className="flex flex-col items-center pt-[6vh] text-center animate-fade-in">
                <AgentAvatar avatar={agent.avatar} name={agent.name} background={agent.avatarBg} size={72} />
                <h1 className="mt-4 text-2xl font-semibold">{agent.name}</h1>
                <p className="mt-1 max-w-md text-sm text-muted">{agent.description}</p>
                <p className="mt-2 text-xs text-subtle">
                  by {agent.author}
                  {model && ` · ${model.label}`}
                </p>
                {agent.starters?.length ? (
                  <div className="mt-8 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
                    {agent.starters.map(starter => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => (noProviders ? setQuickKeyProvider("gemini") : send(starter, [], []))}
                        disabled={streaming}
                        className="group card-interactive flex items-start justify-between gap-3 p-3.5 text-left text-sm disabled:opacity-50"
                      >
                        <span className="relative z-10">{starter}</span>
                        <ArrowUpRight size={15} className="relative z-10 mt-0.5 shrink-0 text-subtle transition-colors group-hover:text-fuchsia-500 dark:group-hover:text-sky-300" />
                      </button>
                    ))}
                  </div>
                ) : null}
                <Link href="/store" className="mt-6 text-xs font-medium text-accent hover:underline">
                  Switch agent in the marketplace
                </Link>
              </div>
            )}

            {messages.map((message, index) => (
              <MessageItem
                key={index}
                message={message}
                index={index}
                agent={agent}
                extraModels={extraModels}
                isLast={index === messages.length - 1}
                streaming={streaming && index === messages.length - 1}
                artifacts={artifactsByKey}
                activeArtifactKey={panel?.key ?? null}
                onOpenArtifact={openArtifact}
                onRegenerate={!streaming && index === messages.length - 1 ? regenerate : undefined}
                onEditUserMessage={!streaming ? editUserMessage : undefined}
                onConfigureKey={p => setQuickKeyProvider(p ?? "gemini")}
                fallbackModels={index === messages.length - 1 && message.error ? fallbackSuggestions.models : undefined}
                fallbackConnectProviders={index === messages.length - 1 && message.error ? fallbackSuggestions.connectProviders : undefined}
                onSwitchModelAndRetry={!streaming && index === messages.length - 1 ? switchModelAndRetry : undefined}
              />
            ))}
          </div>
        </div>

        {!atBottom && messages.length > 0 && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute bottom-32 left-1/2 -translate-x-1/2 rounded-full border border-line bg-surface p-2 shadow-lift"
            aria-label="Scroll to latest"
          >
            <ArrowDown size={16} />
          </button>
        )}

        <div className="shrink-0 px-3 pb-3 pt-1 sm:px-4 sm:pb-4">
          <div className="mx-auto max-w-3xl">
            <Composer
              ref={composerRef}
              value={input}
              onChange={setInput}
              onSubmit={() => (noProviders ? setQuickKeyProvider("gemini") : submit())}
              onStop={() => abortRef.current?.abort()}
              streaming={streaming}
              attachments={attachments}
              onAttachmentsChange={setAttachments}
              placeholder={noProviders ? "Connect a free API key to start chatting…" : `Message ${agent.name}…`}
              toolbar={<ModelSelect value={modelId} onChange={handleModelChange} catalog={catalog} direction="up" className="sm:hidden" />}
            />
            <p className="mt-2 hidden text-center text-[11px] text-subtle sm:block">
              Enter to send · Shift+Enter for new line · Paste images or drop files · AI can make mistakes.
            </p>
          </div>
        </div>
      </section>

      {/* Artifact panel: side-by-side on desktop, full screen on phones */}
      {panel && activeArtifact && (
        <div
          className={`fixed inset-0 z-50 border-l border-line lg:static lg:z-auto ${
            panelExpanded ? "lg:flex-1" : "lg:w-[46%] lg:min-w-[420px] lg:max-w-[900px]"
          }`}
        >
          <ArtifactPanel
            artifacts={artifacts}
            activeKey={panel.key}
            onSelect={key => setPanel({ key, tab: artifactsByKey[key]?.complete ? "preview" : "code" })}
            tab={panel.tab}
            onTabChange={tab => setPanel(p => (p ? { ...p, tab } : p))}
            expanded={panelExpanded}
            onToggleExpanded={() => setPanelExpanded(e => !e)}
            onClose={() => {
              setPanel(null);
              setPanelExpanded(false);
            }}
            streaming={streaming}
            onRestoreVersion={restoreArtifactVersion}
            onFixError={fixArtifactError}
            onShare={shareArtifact}
            shareBusy={shareBusy}
          />
        </div>
      )}

      {showAgentInfo && (
        <AgentDetailModal
          agent={agent}
          availability={availability}
          favorite={favorites.includes(agent.id)}
          onToggleFavorite={() => toggleFavorite(agent.id)}
          onClose={() => setShowAgentInfo(false)}
          onStartChat={startWithPrompt}
          onShare={async () => {
            if (await copyText(buildShareUrl(agent))) setToast("Share link copied");
          }}
        />
      )}

      {quickKeyProvider && (
        <QuickKeyModal
          initialProvider={quickKeyProvider}
          onClose={() => setQuickKeyProvider(null)}
          onConnected={(connectedProvider, discovered) => {
            const first = pickProviderDefaultModel(connectedProvider, discovered, extraModels)?.model;
            if (first) handleModelChange(first);
            setToast(`Connected ${PROVIDERS[connectedProvider].label}`);
          }}
        />
      )}

      {toast && (
        <div role="status" className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-fg px-4 py-2 text-sm text-surface shadow-lift animate-slide-up md:bottom-6">
          {toast}
        </div>
      )}
    </div>
  );
}
