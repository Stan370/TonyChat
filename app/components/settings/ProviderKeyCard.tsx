"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle, ExternalLink, Eye, EyeOff, LogIn, Server, Shield, Trash2 } from "react-feather";
import { PricingBadge } from "../ModelSelect";
import OllamaSetupGuide from "./OllamaSetupGuide";
import { getProviderKeys, getSavedModel, isProviderEntryConfigured, saveModel, setProviderKey, type ProviderKeyEntry } from "@/lib/agentStore";
import { verifyKeyDirect } from "@/lib/browserDirect";
import { modelRef, pickProviderDefaultModel, resolveModel } from "@/lib/modelConfig";
import { OPENROUTER_KEYS_MANAGE_URL, startOpenRouterOAuth } from "@/lib/openrouterOAuth";
import { PROVIDERS, type ModelProvider } from "@/lib/providers";
import type { ModelProviderConfig } from "@/lib/types";

interface ProviderKeyCardProps {
  provider: ModelProvider;
  entry?: ProviderKeyEntry;
  /** The server already has a key (or local URL) for this provider. */
  serverReady: boolean;
  highlighted?: boolean;
}

function mask(key: string) {
  return key.length <= 8 ? "••••" : `${key.slice(0, 4)}…${key.slice(-4)}`;
}

/** One provider: OAuth PKCE (OpenRouter), guided setup (Gemini), direct/proxy toggle, custom URL & verification. */
export default function ProviderKeyCard({ provider, entry, serverReady, highlighted }: ProviderKeyCardProps) {
  const info = PROVIDERS[provider];
  const regions = info.regions ? Object.entries(info.regions) : [];
  const configured = isProviderEntryConfigured(provider, entry);

  const [value, setValue] = useState("");
  const [baseURL, setBaseURL] = useState(entry?.baseURL ?? info.baseURL ?? "");
  const [customModelsText, setCustomModelsText] = useState((entry?.customModels ?? []).join(", "));
  const [show, setShow] = useState(false);
  const [region, setRegion] = useState(entry?.region ?? regions[0]?.[0] ?? "");
  const [direct, setDirect] = useState<boolean>(entry?.direct ?? Boolean(info.browserDirect));
  const [oauthBusy, setOauthBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: "idle" | "checking" | "ok" | "error"; message?: string }>({ kind: "idle" });

  const handleOpenRouterOAuth = async () => {
    setOauthBusy(true);
    try {
      await startOpenRouterOAuth({ returnTo: "/settings#openrouter" });
    } catch (err) {
      setOauthBusy(false);
      setStatus({ kind: "error", message: err instanceof Error ? err.message : "Could not start OpenRouter OAuth." });
    }
  };

  const save = async () => {
    const key = value.trim() || entry?.key?.trim() || "";
    const url = info.customBaseUrl ? baseURL.trim().replace(/\/+$/, "") : undefined;
    const customModels = customModelsText
      .split(/[,\n]/)
      .map(s => s.trim())
      .filter(Boolean);

    if (info.customBaseUrl && !url) {
      setStatus({ kind: "error", message: "Enter a Base URL first." });
      return;
    }
    if (!info.allowEmptyKey && !key) {
      setStatus({ kind: "error", message: "Paste a key first." });
      return;
    }

    setStatus({ kind: "checking" });
    let usedDirect = direct && Boolean(info.browserDirect);
    let result: { ok: boolean; message: string; models?: ModelProviderConfig[] };

    if (usedDirect) {
      const directRes = await verifyKeyDirect({ provider, apiKey: key, baseURL: url, region: region || undefined });
      if (directRes.ok) {
        result = directRes;
      } else if (directRes.corsOrNetwork && provider !== "ollama") {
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

    const wasConfigured = configured;
    const pastedNewKey = Boolean(value.trim());

    setProviderKey(provider, {
      key: key || undefined,
      authMethod: pastedNewKey ? "api-key" : entry?.authMethod ?? "api-key",
      baseURL: url,
      region: region || undefined,
      direct: usedDirect,
      models: result.models,
      customModels: customModels.length ? customModels : undefined,
      verifiedAt: new Date().toISOString(),
    });

    const customConfigs: ModelProviderConfig[] = customModels.map(apiModel => ({
      modelProvider: provider,
      model: modelRef(provider, apiModel),
      apiModel,
      label: apiModel,
      free: info.pricing === "free",
      discovered: true,
      maxTokens: info.maxTokens,
    }));
    const currentSaved = getSavedModel();
    const currentSavedProvider = currentSaved ? resolveModel(currentSaved)?.config.modelProvider : undefined;
    const keysAfter = getProviderKeys();
    const savedHasUserKey = Boolean(currentSavedProvider && isProviderEntryConfigured(currentSavedProvider, keysAfter[currentSavedProvider]));
    if (!wasConfigured || pastedNewKey || !savedHasUserKey) {
      const chosen = pickProviderDefaultModel(provider, [...(result.models ?? []), ...customConfigs], customConfigs);
      if (chosen) saveModel(chosen.model);
    }

    setValue("");
    const totalModels = (result.models?.length ?? 0) + customModels.length;
    const count = totalModels ? ` ${totalModels} model${totalModels === 1 ? "" : "s"} available.` : "";
    setStatus({ kind: "ok", message: `${result.message}${count}` });
  };

  return (
    <section id={provider} className={`card scroll-mt-6 p-5 transition-shadow ${highlighted ? "ring-2 ring-accent/50" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: info.color }} />
        <h3 className="font-semibold">{info.label}</h3>
        <PricingBadge pricing={info.pricing} />
        {provider === "openrouter" && (
          <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
            OAuth PKCE
          </span>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2 text-xs">
          {configured ? (
            <>
              {entry?.authMethod === "oauth" && (
                <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent">OAuth · Revocable</span>
              )}
              {(entry?.direct ?? info.browserDirect) ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  <Shield size={11} /> Direct
                </span>
              ) : (
                <span
                  title="API restricts browser CORS — forwarded via stateless server proxy; API key is never logged or persisted."
                  className="inline-flex items-center gap-1 rounded-md bg-elevated px-1.5 py-0.5 text-[11px] font-medium text-muted"
                >
                  <Server size={11} /> Stateless proxy
                </span>
              )}
              <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle size={13} /> {entry?.key ? `Your key ${mask(entry.key)}` : "Connected"}
              </span>
            </>
          ) : serverReady ? (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle size={13} /> Ready on this server
            </span>
          ) : (
            <span className="text-subtle">Not set up</span>
          )}
        </span>
      </div>

      <p className="mt-2 text-sm text-muted">{info.freeNote}</p>
      {info.pricing === "paid" && provider !== "custom" && (
        <p className="mt-1 text-xs text-subtle">
          Recommended: create a dedicated, budget-capped key for TonyChat instead of reusing your main account key.
        </p>
      )}
      {info.privacyNote && (
        <p className="mt-1.5 inline-flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {info.privacyNote}
        </p>
      )}

      {/* OpenRouter 1-click OAuth PKCE primary action */}
      {provider === "openrouter" && (
        <div className="mt-3.5 flex flex-wrap items-center gap-2 rounded-xl border border-accent/25 bg-accent-soft/30 px-3.5 py-2.5">
          <div className="min-w-0 flex-1 text-xs">
            <span className="font-semibold text-fg">
              {entry?.authMethod === "oauth" ? "Connected via OpenRouter OAuth PKCE" : "1-click OAuth PKCE (no manual copy-paste)"}
            </span>
            <span className="block text-muted">
              Sign in with Google/GitHub on OpenRouter, set a hard spending cap ($0 works for free models), and revoke anytime.
            </span>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button type="button" onClick={handleOpenRouterOAuth} disabled={oauthBusy} className="btn-primary px-3 py-1.5 text-xs">
              <LogIn size={13} /> {oauthBusy ? "Redirecting…" : entry?.authMethod === "oauth" ? "Re-authorize" : "Continue with OpenRouter"}
            </button>
            {entry?.authMethod === "oauth" && (
              <a
                href={OPENROUTER_KEYS_MANAGE_URL}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary px-2.5 py-1.5 text-xs"
              >
                Manage / Revoke <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>
      )}

      {provider === "ollama" && <OllamaSetupGuide />}

      <div className="mt-4 space-y-2.5">
        {info.customBaseUrl && (
          <input
            type="url"
            value={baseURL}
            onChange={e => setBaseURL(e.target.value)}
            placeholder={provider === "ollama" ? "http://localhost:11434/v1" : "https://api.example.com/v1"}
            aria-label={`${info.label} Base URL`}
            spellCheck={false}
            className="input font-mono text-[13px]"
          />
        )}

        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[14rem] flex-1">
            <input
              type={show ? "text" : "password"}
              value={value}
              onChange={e => setValue(e.target.value)}
              onKeyDown={e => e.key === "Enter" && save()}
              placeholder={
                entry?.key
                  ? `Replace key (${mask(entry.key)})`
                  : info.allowEmptyKey
                    ? "API key (optional for local servers)"
                    : provider === "openrouter"
                      ? "Or paste an OpenRouter API key manually"
                      : `Paste your ${info.label} API key`
              }
              aria-label={`${info.label} API key`}
              autoComplete="off"
              spellCheck={false}
              className="input pr-9 font-mono text-[13px]"
            />
            <button
              type="button"
              onClick={() => setShow(s => !s)}
              className="absolute right-1.5 top-1.5 rounded-md p-1 text-subtle hover:text-fg"
              aria-label={show ? "Hide key" : "Show key"}
            >
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {regions.length > 0 && (
            <select value={region} onChange={e => setRegion(e.target.value)} aria-label={`${info.label} region`} className="input w-auto">
              {regions.map(([id, r]) => (
                <option key={id} value={id}>
                  {r.label}
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={save} disabled={status.kind === "checking"} className="btn-primary">
            {status.kind === "checking" ? "Checking…" : configured && !value ? "Re-check" : "Save and test"}
          </button>
          {configured && (
            <button
              type="button"
              onClick={() => {
                setProviderKey(provider, null);
                setStatus({ kind: "idle" });
              }}
              className="btn-secondary px-2.5"
              aria-label={`Remove ${info.label} configuration`}
              title="Remove"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>

        {(provider === "custom" || configured) && (
          <input
            value={customModelsText}
            onChange={e => setCustomModelsText(e.target.value)}
            placeholder={
              provider === "custom"
                ? "Custom model IDs (comma-separated, e.g. qwen-max, llama-3.3-70b)"
                : "Optional extra model IDs (comma-separated, e.g. newly released models)"
            }
            aria-label={`${info.label} custom model IDs`}
            className="input font-mono text-xs"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {info.keyUrl && (
              <a href={info.keyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                {provider === "gemini" ? "Open Google AI Studio (30s free key)" : info.pricing === "paid" ? "Get an API key" : "Get a free key"}{" "}
                <ExternalLink size={12} />
              </a>
            )}
            {info.browserDirect ? (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted">
                <input
                  type="checkbox"
                  checked={direct}
                  onChange={e => setDirect(e.target.checked)}
                  disabled={provider === "ollama"}
                  className="rounded border-line accent-accent"
                />
                <span>Direct from browser (Zero-Trust)</span>
              </label>
            ) : (
              <span
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-2 py-0.5 text-[11px] text-muted"
                title={`${info.label} does not allow direct browser CORS requests. TonyChat proxies requests statelessly in memory and never logs or persists your API key.`}
              >
                <Server size={11} className="shrink-0 text-subtle" />
                CORS-restricted API · stateless server proxy (key never logged or stored)
              </span>
            )}
          </div>
          {status.message && (
            <span role="status" className={status.kind === "error" ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}>
              {status.message}
            </span>
          )}
        </div>
      </div>
    </section>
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
