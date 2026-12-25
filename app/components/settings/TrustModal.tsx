"use client";

import { CheckCircle, ExternalLink, Eye, GitCommit, Key, Lock, Server, Shield, X } from "react-feather";
import Modal from "../ui/Modal";
import { OPENROUTER_KEYS_MANAGE_URL } from "@/lib/openrouterOAuth";

const GITHUB_REPO = "https://github.com/Stan370/TonyChat";
const COMMIT_SHA = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "";
const SHORT_SHA = COMMIT_SHA ? COMMIT_SHA.slice(0, 7) : "";

export function getShortCommitSha(): string {
  return SHORT_SHA;
}

interface TrustModalProps {
  onClose: () => void;
}

/**
 * Transparent 3-tier BYOK security & verification guide:
 * 1. Identity substitution (OAuth PKCE / Scoped Keys)
 * 2. Physical isolation (Self-Host / Docker / Local Ollama / Clean Profile)
 * 3. Self-verification (DevTools Network inspection + Build Commit SHA provenance)
 */
export default function TrustModal({ onClose }: TrustModalProps) {
  return (
    <Modal onClose={onClose} label="Verify Privacy & Security Architecture" size="lg">
      <div className="flex max-h-[88dvh] flex-col">
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <Shield size={18} className="text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-semibold">Don&apos;t Just Trust Us — Verify It</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon">
            <X size={16} />
          </button>
        </header>

        <div className="space-y-4 overflow-y-auto px-5 py-4 text-sm">
          <p className="text-muted">
            Guest mode runs with <b>zero database</b> (optional accounts sync only chats &amp; custom agents — API keys always stay local in your browser).
            Because storing API keys in any hosted web app raises legitimate security questions, TonyChat gives you three verifiable layers of control:
          </p>

          {/* Layer 1 */}
          <section className="rounded-2xl border border-line bg-canvas p-4">
            <h3 className="flex items-center gap-2 font-semibold text-fg">
              <Key size={15} className="text-accent" /> 1. Replace Master Keys with Scoped OAuth (Recommended)
            </h3>
            <ul className="mt-2 space-y-1.5 text-xs leading-5 text-muted">
              <li className="flex items-start gap-1.5">
                <CheckCircle size={13} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <b>OpenRouter OAuth PKCE:</b> Authorize directly on{" "}
                  <code className="rounded bg-elevated px-1 py-0.5 font-mono text-[11px]">openrouter.ai</code>, set a hard spending limit (even{" "}
                  <b>$0</b> to use 20+ free models), and{" "}
                  <a href={OPENROUTER_KEYS_MANAGE_URL} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">
                    revoke access in 1 click <ExternalLink size={10} className="inline" />
                  </a>
                  . Your main account &amp; other keys are never exposed.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle size={13} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <b>First-party keys (Gemini / OpenAI / Anthropic):</b> Create a dedicated key for TonyChat with a monthly budget cap or API restriction,
                  and enable <b>Session only</b> in Settings so it vanishes when you close this tab.
                </span>
              </li>
            </ul>
          </section>

          {/* Layer 2 */}
          <section className="rounded-2xl border border-line bg-canvas p-4">
            <h3 className="flex items-center gap-2 font-semibold text-fg">
              <Server size={15} className="text-accent" /> 2. Physical Isolation (Defeat Browser Extensions &amp; Hosted Risk)
            </h3>
            <ul className="mt-2 space-y-1.5 text-xs leading-5 text-muted">
              <li className="flex items-start gap-1.5">
                <Lock size={13} className="mt-0.5 shrink-0 text-subtle" />
                <span>
                  <b>Self-host via Docker or Vercel (1 min):</b> Put API keys in your own server&apos;s{" "}
                  <code className="rounded bg-elevated px-1 py-0.5 font-mono text-[11px]">.env.local</code> — keys never enter browser JavaScript, so
                  third-party browser extensions cannot read them.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <Lock size={13} className="mt-0.5 shrink-0 text-subtle" />
                <span>
                  <b>100% Local Ollama:</b> Connect directly to{" "}
                  <code className="rounded bg-elevated px-1 py-0.5 font-mono text-[11px]">http://localhost:11434/v1</code> — no keys, no external servers.
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <Lock size={13} className="mt-0.5 shrink-0 text-subtle" />
                <span>
                  <b>Clean Browser Profile:</b> On hosted deployments, using an extension-free Chrome/Firefox profile + <b>Session only</b> storage isolates
                  keys from extensions.
                </span>
              </li>
            </ul>
          </section>

          {/* Layer 3 */}
          <section className="rounded-2xl border border-line bg-canvas p-4">
            <h3 className="flex items-center gap-2 font-semibold text-fg">
              <Eye size={15} className="text-accent" /> 3. Verify Yourself in 3 Seconds
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-5 text-muted">
              <li>
                Press <kbd className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[11px]">F12</kbd> → open the{" "}
                <b>Network</b> tab and send a message in Direct Mode.
              </li>
              <li>
                Confirm the request goes straight to{" "}
                <code className="rounded bg-elevated px-1 py-0.5 font-mono text-[11px]">openrouter.ai</code>,{" "}
                <code className="rounded bg-elevated px-1 py-0.5 font-mono text-[11px]">generativelanguage.googleapis.com</code>, or{" "}
                <code className="rounded bg-elevated px-1 py-0.5 font-mono text-[11px]">api.anthropic.com</code> — never to TonyChat&apos;s server.
                (CORS-restricted APIs — OpenAI, DeepSeek, xAI, Zhipu GLM, and SiliconFlow — route through{" "}
                <code className="rounded bg-elevated px-1 py-0.5 font-mono text-[11px]">/api/chat</code> as a stateless proxy that never logs or stores keys.)
              </li>
              <li>
                Inspect the exact open-source commit running on this deployment:
              </li>
            </ol>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-mono text-fg">
                <GitCommit size={14} className="text-accent" />
                {SHORT_SHA ? (
                  <a href={`${GITHUB_REPO}/commit/${COMMIT_SHA}`} target="_blank" rel="noreferrer" className="font-semibold text-accent hover:underline">
                    Build commit {SHORT_SHA} <ExternalLink size={11} className="inline" />
                  </a>
                ) : (
                  <span>Local / Self-hosted build</span>
                )}
              </span>
              <div className="flex items-center gap-3">
                <a href={`${GITHUB_REPO}/blob/main/SECURITY.md`} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">
                  SECURITY.md <ExternalLink size={11} className="inline" />
                </a>
                <a
                  href={`https://vercel.com/new/clone?repository-url=${encodeURIComponent(GITHUB_REPO)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-accent hover:underline"
                >
                  Deploy your own <ExternalLink size={11} className="inline" />
                </a>
              </div>
            </div>
          </section>
        </div>

        <footer className="flex justify-end border-t border-line px-5 py-3">
          <button type="button" onClick={onClose} className="btn-primary text-xs">
            Got it
          </button>
        </footer>
      </div>
    </Modal>
  );
}
