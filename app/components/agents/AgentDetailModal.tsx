"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Copy, Edit2, GitPullRequest, Heart, MessageSquare, Play, Share2, Trash2, X } from "react-feather";
import AgentAvatar from "../AgentAvatar";
import Modal from "../ui/Modal";
import { PROVIDER_COLORS } from "../ModelSelect";
import { resolveModel } from "@/lib/modelConfig";
import { getPlayableDemosForAgent } from "@/lib/usecases";
import type { Agent, ProviderAvailability } from "@/lib/types";

interface AgentDetailModalProps {
  agent: Agent;
  availability: ProviderAvailability | null;
  favorite: boolean;
  onToggleFavorite: () => void;
  onClose: () => void;
  /** Start a new chat, optionally sending a conversation starter right away. */
  onStartChat: (prompt?: string) => void;
  onShare: () => void;
  onCustomize?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Opens the community GitHub PR submission modal pre-filled with this custom agent. */
  onSubmitToCommunity?: () => void;
}

/** LobeChat-style assistant detail: description, starters, model and the full system prompt. */
export default function AgentDetailModal({
  agent,
  availability,
  favorite,
  onToggleFavorite,
  onClose,
  onStartChat,
  onShare,
  onCustomize,
  onEdit,
  onDelete,
  onSubmitToCommunity,
}: AgentDetailModalProps) {
  const [showPrompt, setShowPrompt] = useState(false);
  const model = resolveModel(agent.model)?.config;
  const modelUnavailable = model && availability && !availability[model.modelProvider];
  const playableDemos = getPlayableDemosForAgent(agent.id);

  return (
    <Modal onClose={onClose} label={agent.name} size="lg">
      <div className="relative overflow-y-auto">
        <div className="h-24 w-full" style={{ background: agent.avatarBg ?? "rgb(var(--accent-soft))" }} />
        <button type="button" onClick={onClose} className="btn-icon absolute right-3 top-3 bg-surface/70 backdrop-blur" aria-label="Close">
          <X size={16} />
        </button>
        <div className="px-6 pb-6">
          <div className="-mt-10 flex items-end justify-between gap-3">
            <AgentAvatar avatar={agent.avatar} name={agent.name} background={agent.avatarBg ? `linear-gradient(${agent.avatarBg}, ${agent.avatarBg}), rgb(var(--surface))` : undefined} size={80} className="border-4 border-surface" />
            <div className="flex gap-1.5 pb-1">
              <button type="button" onClick={onToggleFavorite} className={`btn-secondary px-2.5 ${favorite ? "text-pink-600" : ""}`} aria-pressed={favorite} aria-label={favorite ? "Remove from favorites" : "Add to favorites"} title="Favorite">
                <Heart size={15} fill={favorite ? "currentColor" : "none"} />
              </button>
              <button type="button" onClick={onShare} className="btn-secondary px-2.5" aria-label="Copy share link" title="Copy share link">
                <Share2 size={15} />
              </button>
              {onEdit && (
                <button type="button" onClick={onEdit} className="btn-secondary px-2.5" aria-label="Edit agent" title="Edit">
                  <Edit2 size={15} />
                </button>
              )}
              {onDelete && (
                <button type="button" onClick={onDelete} className="btn-secondary px-2.5 hover:text-red-500" aria-label="Delete agent" title="Delete">
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          </div>

          <h2 className="mt-3 text-2xl font-semibold">{agent.name}</h2>
          <p className="mt-0.5 text-sm text-muted">
            by{" "}
            {agent.authorUrl ? (
              <a href={agent.authorUrl} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">
                {agent.author}
              </a>
            ) : (
              agent.author
            )}{" "}
            · {agent.category}
            {agent.community && " · community contribution"}
            {agent.custom && " · created in this browser"}
          </p>
          <p className="mt-3 text-[15px] leading-7">{agent.description}</p>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {agent.tags.map(tag => (
              <span key={tag} className="tag">#{tag}</span>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => onStartChat()} className="btn-primary">
              <MessageSquare size={16} /> Start chat
            </button>
            {onCustomize && (
              <button type="button" onClick={onCustomize} className="btn-secondary">
                <Copy size={15} /> Customize a copy
              </button>
            )}
            {onSubmitToCommunity && (
              <button type="button" onClick={onSubmitToCommunity} className="btn-secondary">
                <GitPullRequest size={15} /> Submit to marketplace
              </button>
            )}
            <span className="ml-auto inline-flex flex-wrap items-center gap-1.5 text-xs text-muted">
              {model ? (
                <>
                  <span className="h-2 w-2 rounded-full" style={{ background: PROVIDER_COLORS[model.modelProvider] }} />
                  <span>Recommended: {model.label}</span>
                  {modelUnavailable ? (
                    <span className="text-emerald-700 dark:text-emerald-300">(auto-fallback to your free/ready model)</span>
                  ) : !model.free ? (
                    <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                      also works with free models
                    </span>
                  ) : null}
                </>
              ) : (
                "Works with any free or BYOK model"
              )}
            </span>
          </div>

          {playableDemos.length > 0 && (
            <section className="mt-6">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Live demos in Gallery</h3>
                <span className="text-xs text-subtle">Try with zero API key</span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {playableDemos.slice(0, 4).map(demo => (
                  <Link
                    key={demo.id}
                    href={`/usecases?u=${encodeURIComponent(demo.id)}`}
                    onClick={onClose}
                    className="group flex items-center gap-3 rounded-2xl border border-line bg-canvas p-2 transition-colors hover:border-accent/40 hover:bg-elevated"
                  >
                    {demo.demo && (
                      <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-xl bg-elevated">
                        <Image src={demo.demo.cover} alt={demo.title} fill sizes="80px" className="object-cover" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-fg group-hover:text-accent">{demo.title}</div>
                      <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        <Play size={10} fill="currentColor" /> Play &amp; remix
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {agent.starters?.length ? (
            <section className="mt-6">
              <h3 className="mb-2 text-sm font-semibold">Try asking</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {agent.starters.map(starter => (
                  <button key={starter} type="button" onClick={() => onStartChat(starter)} className="group flex items-start justify-between gap-2 rounded-2xl border border-line p-3 text-left text-sm hover:border-accent/40 hover:bg-elevated">
                    {starter}
                    <ArrowUpRight size={15} className="mt-0.5 shrink-0 text-subtle group-hover:text-accent" />
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <section className="mt-6">
            <button type="button" onClick={() => setShowPrompt(s => !s)} className="text-sm font-semibold hover:text-accent">
              {showPrompt ? "Hide" : "Show"} system prompt
            </button>
            {showPrompt && (
              <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-2xl border border-line bg-canvas p-4 font-mono text-xs leading-6 text-muted">{agent.systemPrompt}</pre>
            )}
          </section>
        </div>
      </div>
    </Modal>
  );
}
