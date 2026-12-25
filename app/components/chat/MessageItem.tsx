"use client";

import { useState } from "react";
import { AlertTriangle, ChevronRight, Edit2, FileText, Key, RefreshCw, Shield, Zap } from "react-feather";
import AgentAvatar from "../AgentAvatar";
import { PROVIDER_COLORS } from "../ModelSelect";
import CopyButton from "./CopyButton";
import MessageMarkdown from "./MessageMarkdown";
import { isRetryableModelError, modelLabel as labelFor } from "@/lib/modelConfig";
import type { Artifact } from "@/lib/artifacts";
import { PROVIDERS, type ModelProvider } from "@/lib/providers";
import { splitThinking } from "@/lib/thinking";
import type { Agent, ChatMessage, ModelProviderConfig } from "@/lib/types";

interface MessageItemProps {
  message: ChatMessage;
  index: number;
  agent: Agent;
  extraModels?: ModelProviderConfig[];
  isLast: boolean;
  streaming: boolean;
  artifacts: Record<string, Artifact>;
  activeArtifactKey: string | null;
  onOpenArtifact: (key: string) => void;
  onRegenerate?: () => void;
  onEditUserMessage?: (index: number, nextContent: string) => void;
  onConfigureKey?: (provider?: ModelProvider) => void;
  /** Ready alternative models for 1-click switch & retry on 429/timeout/upstream errors. */
  fallbackModels?: ModelProviderConfig[];
  /** Unconfigured free providers offered as quick backups when rate-limited. */
  fallbackConnectProviders?: ModelProvider[];
  onSwitchModelAndRetry?: (model: string) => void;
}

function TypingDots() {
  return (
    <div className="flex items-center gap-1 py-2" aria-label="Thinking">
      {[0, 1, 2].map(i => (
        <span key={i} className="h-2 w-2 rounded-full bg-subtle animate-dot-bounce" style={{ animationDelay: `${i * 0.16}s` }} />
      ))}
    </div>
  );
}

/** Collapsible reasoning: open while the model is thinking, collapsed once the answer starts. */
function ThinkingBlock({ text, done }: { text: string; done: boolean }) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? !done;
  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setUserOpen(!open)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-xs font-medium text-muted hover:bg-elevated hover:text-fg"
      >
        <ChevronRight size={13} className={`transition-transform ${open ? "rotate-90" : ""}`} />
        {done ? "Thought process" : <span className="animate-pulse">Thinking…</span>}
      </button>
      {open && (
        <div className="mt-1 max-h-72 overflow-y-auto whitespace-pre-wrap border-l-2 border-line pl-3 text-[13px] leading-6 text-muted">
          {text || "…"}
        </div>
      )}
    </div>
  );
}

export default function MessageItem({
  message,
  index,
  agent,
  extraModels = [],
  isLast,
  streaming,
  artifacts,
  activeArtifactKey,
  onOpenArtifact,
  onRegenerate,
  onEditUserMessage,
  onConfigureKey,
  fallbackModels = [],
  fallbackConnectProviders = [],
  onSwitchModelAndRetry,
}: MessageItemProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  if (message.role === "user") {
    const images = (message.attachments ?? []).filter(a => a.kind === "image");
    const files = (message.attachments ?? []).filter(a => a.kind !== "image");
    return (
      <div className="group flex justify-end animate-slide-up">
        <div className="flex max-w-[85%] flex-col items-end gap-1.5">
          {images.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              {images.map((img, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src={img.content}
                  alt={img.name}
                  className="max-h-52 max-w-[260px] rounded-2xl border border-line object-cover shadow-card"
                />
              ))}
            </div>
          )}
          {files.map((file, i) => (
            <span key={i} className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs">
              <FileText size={14} className="text-accent" />
              <span className="font-medium">{file.name}</span>
              <span className="text-subtle">{(file.content.length / 1000).toFixed(1)} KB</span>
            </span>
          ))}
          {editing ? (
            <div className="w-full min-w-[260px] rounded-2xl border border-accent/50 bg-surface p-2.5 shadow-card">
              <textarea
                autoFocus
                value={draft}
                onChange={e => setDraft(e.target.value)}
                rows={Math.min(8, Math.max(2, draft.split("\n").length))}
                className="w-full resize-none bg-transparent text-sm text-fg focus:outline-none"
              />
              <div className="mt-2 flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDraft(message.content);
                    setEditing(false);
                  }}
                  className="btn-secondary px-2.5 py-1 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    if (draft.trim()) onEditUserMessage?.(index, draft.trim());
                  }}
                  className="btn-primary px-2.5 py-1 text-xs"
                >
                  Save &amp; Resend
                </button>
              </div>
            </div>
          ) : (
            message.content && (
              <div className="whitespace-pre-wrap break-words rounded-3xl rounded-tr-lg bg-accent-soft px-4 py-2.5 text-[15px] leading-7 text-fg">
                {message.content}
              </div>
            )
          )}
          {!editing && (
            <div className="flex h-7 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
              {onEditUserMessage && !streaming && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(message.content);
                    setEditing(true);
                  }}
                  className="btn-icon h-7 w-7"
                  aria-label="Edit message"
                  title="Edit & resend"
                >
                  <Edit2 size={13} />
                </button>
              )}
              <CopyButton text={message.content} />
            </div>
          )}
        </div>
      </div>
    );
  }

  const { thinking, answer, thinkingDone } = splitThinking(message.content);
  const pending = streaming && !message.content;
  const modelLabel = message.model ? labelFor(message.model, extraModels) : undefined;
  const looksLikeKeyError = Boolean(
    message.error && (message.errorProvider || /api key|not configured|not set up|rejected|401|403/i.test(message.content)),
  );
  const looksRetryable = Boolean(message.error && isRetryableModelError(message.content, message.errorStatus));
  const isRateLimit = Boolean(
    message.error && (message.errorStatus === 429 || /429|rate[\s-]?limit|quota|too many requests/i.test(message.content)),
  );
  const showFallbackSwitch = Boolean(isLast && onSwitchModelAndRetry && (looksRetryable || fallbackModels.length > 0));

  return (
    <div className="group flex gap-3 animate-fade-in">
      <AgentAvatar avatar={agent.avatar} name={agent.name} background={agent.avatarBg} size={32} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold text-fg">{agent.name}</span>
          {modelLabel && <span className="tag">{modelLabel}</span>}
          {message.direct && (
            <span
              title="Sent directly from your browser (Zero-Trust BYOK)"
              className="inline-flex items-center gap-0.5 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300"
            >
              <Shield size={10} /> Direct
            </span>
          )}
        </div>
        {pending ? (
          <TypingDots />
        ) : message.error ? (
          <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p>{message.content}</p>
              {showFallbackSwitch && (fallbackModels.length > 0 || fallbackConnectProviders.length > 0) && (
                <div className="mt-2.5 rounded-xl border border-red-200/80 bg-surface/80 p-2.5 text-xs text-fg dark:border-red-900/50 dark:bg-surface/40">
                  <div className="mb-1.5 flex items-center gap-1 font-semibold text-fg">
                    <Zap size={12} className="text-accent" />
                    {isRateLimit
                      ? "Hit a rate limit? Switch to a backup model & retry:"
                      : "Switch to another model & retry in 1 click:"}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {fallbackModels.map(m => (
                      <button
                        key={m.model}
                        type="button"
                        onClick={() => onSwitchModelAndRetry?.(m.model)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-fg shadow-card transition-colors hover:border-accent/50 hover:bg-elevated"
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: PROVIDER_COLORS[m.modelProvider] }} />
                        <span>{m.label}</span>
                        <span className="text-[10px] text-subtle">{PROVIDERS[m.modelProvider].label}</span>
                        {m.free && (
                          <span className="rounded bg-emerald-500/15 px-1 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                            FREE
                          </span>
                        )}
                      </button>
                    ))}
                    {onConfigureKey &&
                      fallbackConnectProviders.map(p => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => onConfigureKey(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-dashed border-emerald-500/40 bg-emerald-500/5 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
                        >
                          <Key size={11} /> Add free {PROVIDERS[p].label}
                        </button>
                      ))}
                  </div>
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {looksLikeKeyError && onConfigureKey && (
                  <button
                    type="button"
                    onClick={() => onConfigureKey(message.errorProvider)}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    <Key size={12} /> Connect API key
                  </button>
                )}
                {isLast && onRegenerate && (
                  <button type="button" onClick={onRegenerate} className="inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2">
                    <RefreshCw size={12} /> Try again
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <>
            {thinking !== null && <ThinkingBlock text={thinking} done={thinkingDone && (!streaming || answer.length > 0)} />}
            <MessageMarkdown
              content={answer}
              messageIndex={index}
              artifacts={artifacts}
              activeArtifactKey={activeArtifactKey}
              onOpenArtifact={onOpenArtifact}
            />
          </>
        )}
        {!pending && !message.error && !(streaming && isLast) && (
          <div className={`mt-1 flex items-center gap-0.5 transition-opacity ${isLast ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
            <CopyButton text={answer} label="Copy reply" />
            {isLast && onRegenerate && (
              <button type="button" onClick={onRegenerate} className="btn-icon h-7 w-7" aria-label="Regenerate reply" title="Regenerate">
                <RefreshCw size={14} />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
