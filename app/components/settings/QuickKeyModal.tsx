"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle, ExternalLink, Eye, EyeOff, Lock, Shield, X } from "react-feather";
import Modal from "../ui/Modal";
import { getKeyStorageMode, getProviderKeys, setKeyStorageMode, setProviderKey } from "@/lib/agentStore";
import { verifyKeyDirect } from "@/lib/browserDirect";
import { MODEL_PROVIDERS, PROVIDERS, type ModelProvider } from "@/lib/providers";
import type { ModelProviderConfig } from "@/lib/types";

interface QuickKeyModalProps {
  /** Provider to pre-select (defaults to Google Gemini — fastest free key). */
  initialProvider?: ModelProvider;
  /** Optional model reference the user clicked before opening this modal. */
  pendingModel?: string;
  onClose: () => void;
  /** Called after a key/endpoint is successfully verified & saved. */
  onConnected?: (provider: ModelProvider, models?: ModelProviderConfig[]) => void;
}

const ORDERED_PROVIDERS: ModelProvider[] = [
  ...MODEL_PROVIDERS.filter(p => PROVIDERS[p].pricing !== "paid" && p !== "ollama"),
  ...MODEL_PROVIDERS.filter(p => PROVIDERS[p].pricing === "paid" && p !== "custom"),
  "ollama",
  "custom",
];

/** Inline BYOK connect modal so users can add a free/paid key without leaving Home or Chat. */
export default function QuickKeyModal({ initialProvider = "gemini", pendingModel, onClose, onConnected }: QuickKeyModalProps) {
  const existingAll = getProviderKeys();
  const [provider, setProvider] = useState<ModelProvider>(initialProvider);
  const info = PROVIDERS[provider];
  const existing = existingAll[provider];
  const regions = info.regions ? Object.entries(info.regions) : [];

  const [apiKey, setApiKey] = useState("");
  const [baseURL, setBaseURL] = useState(existing?.baseURL ?? info.baseURL ?? "");
  const [customModelsText, setCustomModelsText] = useState((existing?.customModels ?? []).join(", "));
  const [region, setRegion] = useState(existing?.region ?? regions[0]?.[0] ?? "");
  const [direct, setDirect] = useState<boolean>(existing?.direct ?? Boolean(info.browserDirect));
  const [sessionOnly, setSessionOnly] = useState<boolean>(getKeyStorageMode() === "session");
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState<{ kind: "idle" | "checking" | "ok" | "error"; message?: string }>({ kind: "idle" });

  const switchProvider = (next: ModelProvider) => {
    const nextInfo = PROVIDERS[next];
    const nextEntry = getProviderKeys()[next];
    const nextRegions = nextInfo.regions ? Object.entries(nextInfo.regions) : [];
    setProvider(next);
    setApiKey("");
    setBaseURL(nextEntry?.baseURL ?? nextInfo.baseURL ?? "");
    setCustomModelsText((nextEntry?.customModels ?? []).join(", "));
    setRegion(nextEntry?.region ?? nextRegions[0]?.[0] ?? "");
    setDirect(nextEntry?.direct ?? Boolean(nextInfo.browserDirect));
    setStatus({ kind: "idle" });
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = apiKey.trim() || existing?.key?.trim() || "";
    const url = info.customBaseUrl ? baseURL.trim().replace(/\/+$/, "") : undefined;
    const customModels = customModelsText
      .split(/[,\n]/)
      .map(s => s.trim())
      .filter(Boolean);

    if (info.customBaseUrl && !url) {
      setStatus({ kind: "error", message: "Enter an endpoint Base URL first." });
      return;
    }
    if (!info.allowEmptyKey && !key) {
      setStatus({ kind: "error", message: `Paste your ${info.label} API key first.` });
      return;
    }

    setStatus({ kind: "checking" });
    setKeyStorageMode(sessionOnly ? "session" : "local");

    let usedDirect = direct && Boolean(info.browserDirect);
    let result: { ok: boolean; message: string; models?: ModelProviderConfig[] };

    if (usedDirect) {
      const directRes = await verifyKeyDirect({ provider, apiKey: key, baseURL: url, region: region || undefined });
      if (directRes.ok) {
        result = directRes;
      } else if (directRes.corsOrNetwork && provider !== "ollama") {
        // Fallback to server proxy when browser CORS blocks a custom/provider endpoint.
        usedDirect = false;
        result = await verifyViaProxy(provider, key, region, url);
      } else {
        result = directRes;
      }
    } else {
      result = await verifyViaProxy(provider, key, region, url);
    }

    if (!result.ok) {
      setStatus({ kind: "error", message: result.message });
      return;
    }

    setProviderKey(provider, {
      key: key || undefined,
      baseURL: url,
      region: region || undefined,
      direct: usedDirect,
      models: result.models,
      customModels: customModels.length ? customModels : existing?.customModels,
      verifiedAt: new Date().toISOString(),
    });

    const count = result.models?.length ? ` (${result.models.length} models loaded)` : "";
    setStatus({ kind: "ok", message: `${result.message}${count}` });
    onConnected?.(provider, result.models);
    setTimeout(onClose, 450);
  };

  return (
    <Modal onClose={onClose} label={`Connect ${info.label}`} size="md">
      <form onSubmit={handleConnect} className="flex flex-col">
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: info.color }} />
            <h2 className="text-base font-semibold">Connect {info.label}</h2>
            {info.pricing !== "paid" && (
              <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                {info.pricing === "free" ? "Free" : "Free tier"}
              </span>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon">
            <X size={16} />
          </button>
        </header>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
          {/* Quick provider switcher pills */}
          <div className="flex flex-wrap gap-1.5">
            {ORDERED_PROVIDERS.map(p => {
              const pInfo = PROVIDERS[p];
              const selected = p === provider;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => switchProvider(p)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected ? "bg-accent text-accent-fg" : "border border-line bg-surface text-muted hover:bg-elevated hover:text-fg"
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: selected ? "currentColor" : pInfo.color }} />
                  {pInfo.label}
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-line bg-canvas p-3 text-xs leading-5 text-muted">
            <p>{info.freeNote}</p>
            {pendingModel && (
              <p className="mt-1 font-medium text-fg">
                Unlocks <code className="rounded bg-elevated px-1 py-0.5 font-mono text-[11px]">{pendingModel}</code> and keeps your drafted prompt.
              </p>
            )}
            {info.privacyNote && (
              <p className="mt-1.5 inline-flex items-start gap-1 text-amber-700 dark:text-amber-300">
                <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {info.privacyNote}
              </p>
            )}
          </div>

          {info.customBaseUrl && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium">Endpoint Base URL</span>
              <input
                type="url"
                value={baseURL}
                onChange={e => setBaseURL(e.target.value)}
                placeholder={provider === "ollama" ? "http://localhost:11434/v1" : "https://api.example.com/v1"}
                className="input font-mono text-[13px]"
                spellCheck={false}
              />
            </label>
          )}

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium">{info.allowEmptyKey ? "API Key (optional)" : `${info.label} API Key`}</span>
              {info.keyUrl && (
                <a href={info.keyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                  {info.pricing === "paid" ? "Get API key" : "Get a free key (1 min)"} <ExternalLink size={11} />
                </a>
              )}
            </div>
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                autoFocus={!info.customBaseUrl}
                value={apiKey}
                onChange={e => setApiKey(e.target.value)}
                placeholder={existing?.key ? "Paste new key or leave blank to re-test" : `Paste your ${info.label} API key`}
                autoComplete="off"
                spellCheck={false}
                className="input pr-9 font-mono text-[13px]"
              />
              <button
                type="button"
                onClick={() => setShowKey(s => !s)}
                className="absolute right-2 top-2 rounded-md p-1 text-subtle hover:text-fg"
                aria-label={showKey ? "Hide key" : "Show key"}
              >
                {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {regions.length > 0 && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium">Region</span>
              <select value={region} onChange={e => setRegion(e.target.value)} className="input">
                {regions.map(([id, r]) => (
                  <option key={id} value={id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {provider === "custom" && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium">Model IDs (optional, comma-separated)</span>
              <input
                value={customModelsText}
                onChange={e => setCustomModelsText(e.target.value)}
                placeholder="e.g. qwen-max, llama-3.3-70b (auto-discovered if /models works)"
                className="input font-mono text-xs"
              />
            </label>
          )}

          {/* Zero-Trust & storage options */}
          <div className="space-y-2 rounded-xl border border-line bg-surface p-3 text-xs">
            {info.browserDirect && (
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={direct}
                  onChange={e => setDirect(e.target.checked)}
                  disabled={provider === "ollama"}
                  className="mt-0.5 rounded border-line accent-accent"
                />
                <span>
                  <span className="inline-flex items-center gap-1 font-medium text-fg">
                    <Shield size={12} className="text-emerald-600 dark:text-emerald-400" /> Direct Mode (Zero-Trust)
                  </span>
                  <span className="block text-muted">Requests go straight from your browser to {info.label}. Your key never touches TonyChat&apos;s server.</span>
                </span>
              </label>
            )}
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                checked={sessionOnly}
                onChange={e => setSessionOnly(e.target.checked)}
                className="mt-0.5 rounded border-line accent-accent"
              />
              <span>
                <span className="inline-flex items-center gap-1 font-medium text-fg">
                  <Lock size={12} className="text-subtle" /> Session only
                </span>
                <span className="block text-muted">Keep keys in sessionStorage only — cleared automatically when you close this tab.</span>
              </span>
            </label>
          </div>

          {status.message && (
            <p
              role="status"
              className={`flex items-start gap-1.5 text-xs ${
                status.kind === "error" ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {status.kind === "ok" && <CheckCircle size={14} className="mt-0.5 shrink-0" />}
              <span>{status.message}</span>
            </p>
          )}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-line px-5 py-3.5">
          <Link href={`/settings#${provider}`} onClick={onClose} className="text-xs font-medium text-muted hover:text-fg">
            Full Settings →
          </Link>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn-secondary text-xs">
              Cancel
            </button>
            <button type="submit" disabled={status.kind === "checking"} className="btn-primary text-xs">
              {status.kind === "checking" ? "Verifying…" : "Save & Connect"}
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}

async function verifyViaProxy(provider: ModelProvider, apiKey: string, region?: string, baseURL?: string) {
  try {
    const response = await fetch("/api/models", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { "X-Provider-Key": apiKey } : {}),
        ...(region ? { "X-Provider-Region": region } : {}),
        ...(baseURL ? { "X-Provider-Base-Url": baseURL } : {}),
      },
      body: JSON.stringify({ provider }),
    });
    return await response.json().catch(() => ({ ok: false, message: `Check failed (HTTP ${response.status}).` }));
  } catch {
    return { ok: false, message: "Couldn't reach TonyChat's server. Check your connection." };
  }
}
