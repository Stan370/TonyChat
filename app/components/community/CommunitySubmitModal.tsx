"use client";

import { useMemo, useState } from "react";
import { CheckCircle, ExternalLink, GitHub, GitPullRequest, X } from "react-feather";
import CopyButton from "../chat/CopyButton";
import Modal from "../ui/Modal";
import { AGENT_CATEGORIES, AVATAR_CHOICES, BUILTIN_AGENTS } from "@/lib/agents";
import {
  buildCommunityAgentEntry,
  buildCommunityUseCaseEntry,
  buildGitHubIssueSubmissionUrl,
  COMMUNITY_AGENTS_EDIT_URL,
  COMMUNITY_AGENTS_FILE_PATH,
  COMMUNITY_USECASES_EDIT_URL,
  COMMUNITY_USECASES_FILE_PATH,
} from "@/lib/community";
import { USE_CASE_CATEGORIES } from "@/lib/usecases";
import type { Agent, UseCaseCategory } from "@/lib/types";

export type CommunitySubmitKind = "agent" | "usecase";

interface CommunitySubmitModalProps {
  initialKind?: CommunitySubmitKind;
  /** Pre-fill the submission form directly from an existing custom agent. */
  initialAgent?: Agent;
  onClose: () => void;
}

const USECASE_CAT_OPTIONS = USE_CASE_CATEGORIES.filter(
  (c): c is { id: UseCaseCategory; label: string } => c.id !== "featured" && c.id !== "all",
);

/**
 * Community submission modal that generates a validated JSON catalog entry and
 * offers 1-click GitHub PR editing (data/community-*.json) or pre-filled GitHub Issue submission.
 */
export default function CommunitySubmitModal({ initialKind = "agent", initialAgent, onClose }: CommunitySubmitModalProps) {
  const [kind, setKind] = useState<CommunitySubmitKind>(initialAgent ? "agent" : initialKind);

  // Agent fields
  const [agentName, setAgentName] = useState(initialAgent?.name ?? "");
  const [agentDesc, setAgentDesc] = useState(initialAgent?.description ?? "");
  const [agentCategory, setAgentCategory] = useState(initialAgent?.category ?? "Development");
  const [agentTags, setAgentTags] = useState((initialAgent?.tags ?? []).join(", "));
  const [agentAvatar, setAgentAvatar] = useState(initialAgent?.avatar ?? "🤖");
  const [agentModel, setAgentModel] = useState(initialAgent?.model ?? "gemini-4-hydrogen");
  const [agentPrompt, setAgentPrompt] = useState(initialAgent?.systemPrompt ?? "");
  const [agentStarters, setAgentStarters] = useState((initialAgent?.starters ?? []).join("\n"));

  // Use case fields
  const [ucTitle, setUcTitle] = useState("");
  const [ucDesc, setUcDesc] = useState("");
  const [ucCategory, setUcCategory] = useState<UseCaseCategory>("websites");
  const [ucEmoji, setUcEmoji] = useState("⚡");
  const [ucAgentId, setUcAgentId] = useState("web-builder");
  const [ucPrompt, setUcPrompt] = useState("");

  // Shared author handle
  const [author, setAuthor] = useState(initialAgent?.author && initialAgent.author !== "You" ? initialAgent.author : "");

  const jsonSnippet = useMemo(() => {
    if (kind === "agent") {
      const entry = buildCommunityAgentEntry({
        name: agentName || "My Specialist Agent",
        description: agentDesc || "Describe what this agent helps users accomplish.",
        category: agentCategory,
        tags: agentTags.split(",").map(s => s.trim()).filter(Boolean),
        avatar: agentAvatar,
        avatarBg: initialAgent?.avatarBg,
        author,
        model: agentModel || undefined,
        systemPrompt: agentPrompt || "You are a helpful specialist...",
        starters: agentStarters.split("\n").map(s => s.trim()).filter(Boolean),
      });
      return JSON.stringify(entry, null, 2);
    }
    const entry = buildCommunityUseCaseEntry({
      title: ucTitle || "Interactive SaaS Dashboard",
      description: ucDesc || "Describe what the use case builds or solves.",
      category: ucCategory,
      emoji: ucEmoji,
      agentId: ucAgentId,
      author,
      prompt: ucPrompt || "Build an interactive single-file HTML tool that...",
    });
    return JSON.stringify(entry, null, 2);
  }, [
    kind,
    agentName,
    agentDesc,
    agentCategory,
    agentTags,
    agentAvatar,
    initialAgent?.avatarBg,
    author,
    agentModel,
    agentPrompt,
    agentStarters,
    ucTitle,
    ucDesc,
    ucCategory,
    ucEmoji,
    ucAgentId,
    ucPrompt,
  ]);

  const targetPath = kind === "agent" ? COMMUNITY_AGENTS_FILE_PATH : COMMUNITY_USECASES_FILE_PATH;
  const editUrl = kind === "agent" ? COMMUNITY_AGENTS_EDIT_URL : COMMUNITY_USECASES_EDIT_URL;
  const submissionTitle = kind === "agent" ? agentName || "New community agent" : ucTitle || "New community use case";
  const issueUrl = useMemo(() => buildGitHubIssueSubmissionUrl(kind, submissionTitle, jsonSnippet), [kind, submissionTitle, jsonSnippet]);

  const isComplete =
    kind === "agent"
      ? Boolean(agentName.trim() && agentPrompt.trim())
      : Boolean(ucTitle.trim() && ucPrompt.trim());

  return (
    <Modal onClose={onClose} label="Submit to TonyChat Community" size="lg">
      <div className="flex max-h-[90dvh] flex-col">
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <GitPullRequest size={18} className="text-accent" />
            <div>
              <h2 className="text-base font-semibold">Submit to TonyChat Community</h2>
              <p className="text-xs text-muted">Publish your agent or use case to the public directory via a 1-file GitHub PR or Issue.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon">
            <X size={16} />
          </button>
        </header>

        <div className="space-y-4 overflow-y-auto px-5 py-4 text-sm">
          {!initialAgent && (
            <div className="inline-flex rounded-xl bg-elevated p-1" role="tablist" aria-label="Submission type">
              <button
                type="button"
                role="tab"
                aria-selected={kind === "agent"}
                onClick={() => setKind("agent")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  kind === "agent" ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
                }`}
              >
                Community Agent
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={kind === "usecase"}
                onClick={() => setKind("usecase")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  kind === "usecase" ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
                }`}
              >
                Gallery Demo (Playable)
              </button>
            </div>
          )}

          {kind === "agent" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-medium">Agent name *</span>
                <input className="input" value={agentName} onChange={e => setAgentName(e.target.value)} placeholder="e.g. SQL & Schema Lab" maxLength={60} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium">GitHub handle (credit)</span>
                <input className="input" value={author} onChange={e => setAuthor(e.target.value)} placeholder="@your-github-handle" maxLength={60} />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-medium">Short description</span>
                <input className="input" value={agentDesc} onChange={e => setAgentDesc(e.target.value)} placeholder="One sentence explaining what this agent excels at" maxLength={300} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium">Category</span>
                <select className="input" value={agentCategory} onChange={e => setAgentCategory(e.target.value)}>
                  {AGENT_CATEGORIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium">Recommended model (free-friendly preferred)</span>
                <input className="input font-mono text-xs" value={agentModel} onChange={e => setAgentModel(e.target.value)} placeholder="gemini-4-hydrogen" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium">Avatar emoji</span>
                <div className="flex items-center gap-2">
                  <input className="input w-16 text-center text-base" value={agentAvatar} onChange={e => setAgentAvatar(e.target.value)} maxLength={4} />
                  <div className="flex flex-wrap gap-1">
                    {AVATAR_CHOICES.slice(0, 6).map(e => (
                      <button
                        key={e}
                        type="button"
                        onClick={() => setAgentAvatar(e)}
                        className={`rounded-lg px-1.5 py-1 text-sm hover:bg-elevated ${agentAvatar === e ? "bg-accent-soft" : ""}`}
                      >
                        {e}
                      </button>
                    ))}
                  </div>
                </div>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium">Tags (comma-separated)</span>
                <input className="input" value={agentTags} onChange={e => setAgentTags(e.target.value)} placeholder="sql, postgres, mermaid" />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-medium">System prompt *</span>
                <textarea
                  className="input min-h-[96px] font-mono text-xs"
                  value={agentPrompt}
                  onChange={e => setAgentPrompt(e.target.value)}
                  placeholder="Instructions that shape the agent's behavior and output format…"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-medium">Starter prompts (optional, one per line)</span>
                <textarea
                  className="input min-h-[60px] text-xs"
                  value={agentStarters}
                  onChange={e => setAgentStarters(e.target.value)}
                  placeholder="Design a multi-tenant SaaS schema&#10;Optimize a slow Postgres join query"
                />
              </label>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-medium">Demo title *</span>
                <input className="input" value={ucTitle} onChange={e => setUcTitle(e.target.value)} placeholder="e.g. SaaS Pricing Calculator" maxLength={80} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium">GitHub handle (credit)</span>
                <input className="input" value={author} onChange={e => setAuthor(e.target.value)} placeholder="@your-github-handle" maxLength={60} />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-medium">Short description</span>
                <input className="input" value={ucDesc} onChange={e => setUcDesc(e.target.value)} placeholder="What this prompt or playable example creates" maxLength={240} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium">Category</span>
                <select className="input" value={ucCategory} onChange={e => setUcCategory(e.target.value as UseCaseCategory)}>
                  {USECASE_CAT_OPTIONS.map(c => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium">Agent</span>
                <select className="input" value={ucAgentId} onChange={e => setUcAgentId(e.target.value)}>
                  {BUILTIN_AGENTS.map(a => (
                    <option key={a.id} value={a.id}>{a.avatar} {a.name}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium">Emoji</span>
                <input className="input w-20 text-center text-base" value={ucEmoji} onChange={e => setUcEmoji(e.target.value)} maxLength={4} />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-medium">Prompt *</span>
                <textarea
                  className="input min-h-[96px] text-xs"
                  value={ucPrompt}
                  onChange={e => setUcPrompt(e.target.value)}
                  placeholder="Write a clear, self-contained prompt that creates a useful result or interactive HTML artifact…"
                />
              </label>
            </div>
          )}

          {/* Live schema-valid JSON preview */}
          <div className="rounded-2xl border border-line bg-canvas p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-fg">
                Generated entry for <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-[11px]">{targetPath}</code>
              </span>
              <CopyButton text={jsonSnippet} label="Copy JSON" showLabel className="border border-line bg-surface px-2 py-1" />
            </div>
            <pre className="max-h-48 overflow-auto rounded-xl border border-line bg-surface p-3 font-mono text-[11.5px] leading-5 text-fg">
              {jsonSnippet}
            </pre>
            <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1">
                <CheckCircle size={12} className="text-emerald-600 dark:text-emerald-400" /> Validated schema
              </span>
              <span>
                · Append to the JSON array in a GitHub PR
                {kind === "usecase" ? " (with your single-file HTML in public/examples/sites/)" : ""}, or submit via a pre-filled Issue (no Git required).
              </span>
            </div>
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3.5">
          <span className="text-xs text-subtle">
            {isComplete ? "Ready to submit!" : "Fill in the required (*) fields to customize your JSON."}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <a href={issueUrl} target="_blank" rel="noreferrer" className="btn-secondary text-xs">
              <GitHub size={13} /> Submit via Issue <ExternalLink size={11} />
            </a>
            <a href={editUrl} target="_blank" rel="noreferrer" className="btn-primary text-xs">
              <GitPullRequest size={13} /> Open GitHub PR Editor <ExternalLink size={11} />
            </a>
          </div>
        </footer>
      </div>
    </Modal>
  );
}
