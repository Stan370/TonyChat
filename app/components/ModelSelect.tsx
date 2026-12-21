"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, ChevronRight, Key, Lock, LogIn, Plus, Search, Shield } from "react-feather";
import PortalPopover from "./ui/PortalPopover";
import QuickKeyModal from "./settings/QuickKeyModal";
import { getProviderKeys, shouldUseDirectMode } from "@/lib/agentStore";
import { findModel, modelRef, pickProviderDefaultModel } from "@/lib/modelConfig";
import { startOpenRouterOAuth } from "@/lib/openrouterOAuth";
import { MODEL_PROVIDERS, PROVIDERS, PROVIDER_COLORS, type ModelProvider } from "@/lib/providers";
import type { ModelProviderConfig, ProviderAvailability } from "@/lib/types";

export { PROVIDER_COLORS };

type FilterMode = "all" | "ready" | "free";

interface ModelSelectProps {
  /** Selected model reference, or "" for the "auto" option. */
  value: string;
  onChange: (model: string) => void;
  /** From useModelCatalog(): all known models and which providers are usable. */
  catalog: {
    models: ModelProviderConfig[];
    availability: ProviderAvailability | null;
    userAvailability?: ProviderAvailability;
    serverAvailability?: ProviderAvailability | null;
  };
  /** Adds an "auto" option (value ""), e.g. "Auto (agent's choice)". */
  autoLabel?: string;
  /** Shown on the button when value is "" (defaults to autoLabel). */
  autoHint?: string;
  /** Model that Auto currently resolves to (shown on the button and Auto option). */
  autoModel?: ModelProviderConfig;
  align?: "left" | "right";
  direction?: "down" | "up";
  className?: string;
}

export function PricingBadge({ pricing, compact = false }: { pricing: "free" | "free-tier" | "paid"; compact?: boolean }) {
  if (pricing === "paid") return null;
  return (
    <span className="shrink-0 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
      {pricing === "free" ? (compact ? "Free" : "Free API") : compact ? "Free tier" : "Free tier"}
    </span>
  );
}

/**
 * Portal-rendered model switcher grouped by provider.
 * - Immune to ancestor overflow clipping (Home hero, Modals, narrow screens).
 * - Clearly distinguishes Ready models vs Free-tier BYOK models vs Paid models.
 * - Lets visitors expand unconfigured providers to inspect all models & connect a key inline.
 */
export default function ModelSelect({
  value,
  onChange,
  catalog,
  autoLabel,
  autoHint,
  autoModel,
  align = "left",
  direction = "down",
  className = "",
}: ModelSelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [expandedLocked, setExpandedLocked] = useState<Record<string, boolean>>({});
  const [connectModal, setConnectModal] = useState<{ provider: ModelProvider; pendingModel?: string } | null>(null);

  const { models, availability, userAvailability, serverAvailability } = catalog;
  const current = value ? findModel(value, models) : undefined;
  const displayModel = current ?? autoModel;

  const readyCount = useMemo(
    () => MODEL_PROVIDERS.filter(p => Boolean(availability?.[p] || userAvailability?.[p])).length,
    [availability, userAvailability],
  );
  const readyFreeCount = useMemo(
    () => models.filter(m => m.free && Boolean(availability?.[m.modelProvider] || userAvailability?.[m.modelProvider])).length,
    [availability, userAvailability, models],
  );

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MODEL_PROVIDERS.map(provider => {
      const info = PROVIDERS[provider];
      const userAvailable = Boolean(userAvailability?.[provider]);
      const serverAvailable = Boolean(serverAvailability?.[provider]);
      const available = userAvailable || (availability !== null && Boolean(availability[provider]));
      const providerMatches = !q || info.label.toLowerCase().includes(q) || provider.includes(q);
      const items = models.filter(
        m =>
          m.modelProvider === provider &&
          (filter !== "free" || m.free) &&
          (providerMatches || m.label.toLowerCase().includes(q) || m.model.toLowerCase().includes(q)),
      );
      return { provider, info, available, userAvailable, serverAvailable, items, providerMatches };
    })
      .filter(g => {
        if (filter === "ready") return g.available && g.items.length > 0;
        if (filter === "free") {
          if (g.available) return g.items.length > 0;
          return g.info.byok && g.info.pricing !== "paid" && (g.providerMatches || g.items.length > 0);
        }
        if (g.available) return g.items.length > 0 || (g.provider === "custom" && g.providerMatches);
        return g.info.byok && (g.providerMatches || g.items.length > 0);
      })
      // User's own BYOK providers first, then server-provided ready providers, then unconfigured free-tier before paid.
      .sort(
        (a, b) =>
          Number(b.userAvailable) - Number(a.userAvailable) ||
          Number(b.available) - Number(a.available) ||
          (a.available ? 0 : Number(a.info.pricing === "paid") - Number(b.info.pricing === "paid")),
      );
  }, [models, availability, userAvailability, serverAvailability, query, filter]);

  const choose = (model: string) => {
    onChange(model);
    setOpen(false);
    setQuery("");
  };

  const openQuickConnect = (provider: ModelProvider, pendingModel?: string) => {
    setOpen(false);
    setConnectModal({ provider, pendingModel });
  };

  const toggleExpandLocked = (provider: ModelProvider) => {
    setExpandedLocked(prev => ({ ...prev, [provider]: !prev[provider] }));
  };

  // Show Auto option only if not searching and (not filtering to free with 0 ready free models).
  const showAuto = Boolean(autoLabel && !query && (filter !== "free" || readyFreeCount > 0));
  const customQueryId = query.trim();
  const canUseCustomModelId =
    customQueryId.length >= 2 &&
    /^[\w.\-/:@+]{2,140}$/.test(customQueryId) &&
    readyCount > 0 &&
    !models.some(m => m.model.toLowerCase() === customQueryId.toLowerCase() || (m.apiModel ?? "").toLowerCase() === customQueryId.toLowerCase());

  const firstReadyProvider =
    MODEL_PROVIDERS.find(p => userAvailability?.[p]) ??
    (availability ? MODEL_PROVIDERS.find(p => availability[p]) : undefined);

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-fg transition-colors hover:bg-elevated"
      >
        {displayModel && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: PROVIDER_COLORS[displayModel.modelProvider] }} />}
        <span className="max-w-[14rem] truncate">
          {current
            ? current.label
            : autoModel
              ? `${autoHint ?? autoLabel ?? "Auto"} · ${autoModel.label}`
              : autoHint ?? autoLabel ?? "Choose model"}
        </span>
        {displayModel?.free && <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">FREE</span>}
        <ChevronDown size={14} className="shrink-0 text-subtle" />
      </button>

      <PortalPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        align={align}
        direction={direction}
        width={360}
        maxHeight={520}
      >
        {/* Search + Filter tabs */}
        <div className="space-y-2 border-b border-line p-2.5">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2.5 text-subtle" />
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search models or paste any model ID…"
              aria-label="Search models"
              className="input py-1.5 pl-8 text-[13px]"
            />
          </div>
          <div className="flex items-center gap-1" role="tablist" aria-label="Filter models">
            {(
              [
                ["all", "All models"],
                ["ready", `Ready (${readyCount})`],
                ["free", "Free tier"],
              ] as [FilterMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={filter === mode}
                onClick={() => setFilter(mode)}
                className={`flex-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                  filter === mode
                    ? mode === "free"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-accent-soft text-accent"
                    : "text-muted hover:bg-elevated hover:text-fg"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Helpful clarity banner when viewing Free tier with no free key configured yet */}
        {filter === "free" && readyFreeCount === 0 && (
          <div className="space-y-2 border-b border-emerald-500/20 bg-emerald-500/5 px-3 py-2.5 text-[11px] leading-4 text-emerald-800 dark:text-emerald-200">
            <p>
              <b>Start free (no credit card):</b> Sign in with <b>OpenRouter OAuth</b> (1 click, set a $0 cap, revoke anytime) or paste a free Google Gemini /
              Groq key below.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  const target = typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "/";
                  startOpenRouterOAuth({ returnTo: target });
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-fg hover:bg-accent/90"
              >
                <LogIn size={11} /> Continue with OpenRouter (OAuth)
              </button>
              <button
                type="button"
                onClick={() => openQuickConnect("gemini")}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-600/30 bg-surface px-2 py-1 text-[11px] font-semibold text-fg hover:bg-elevated"
              >
                <Key size={11} /> Gemini free key
              </button>
            </div>
          </div>
        )}

        <div role="listbox" className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {showAuto && (
            <button
              type="button"
              role="option"
              aria-selected={!value}
              onClick={() => choose("")}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm hover:bg-elevated"
            >
              <span>
                <span className="block font-medium">{autoLabel}</span>
                <span className="block text-xs text-muted">
                  {autoModel
                    ? `Currently uses ${autoModel.label} (${PROVIDERS[autoModel.modelProvider].label})`
                    : "Use the agent's recommended available model"}
                </span>
              </span>
              {!value && <Check size={14} className="text-accent" />}
            </button>
          )}

          {groups.map(({ provider, info, available, userAvailable, serverAvailable, items }, index) => {
            const direct = userAvailable && shouldUseDirectMode(provider);
            const isOAuth = userAvailable && getProviderKeys()[provider]?.authMethod === "oauth";
            // Auto-expand unconfigured providers when user is searching or browsing Free tier
            const isExpanded = Boolean(expandedLocked[provider] || query.trim().length > 0 || (filter === "free" && index < 2));

            if (available) {
              return (
                <div key={provider} className="mt-1">
                  <div className="flex items-center gap-1.5 px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-subtle">
                    <span className="h-2 w-2 rounded-full" style={{ background: info.color }} />
                    <span>{info.label}</span>
                    <PricingBadge pricing={info.pricing} compact />
                    {isOAuth || direct ? (
                      <span
                        title={isOAuth ? "Connected via scoped OpenRouter OAuth PKCE in Direct Mode" : "Zero-Trust Direct Mode: key stays in your browser"}
                        className="ml-auto inline-flex items-center gap-1 text-[10px] font-medium normal-case text-emerald-600 dark:text-emerald-400"
                      >
                        <Shield size={10} /> {isOAuth ? "OAuth · Direct" : "Direct"}
                      </span>
                    ) : userAvailable ? (
                      <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-medium normal-case text-emerald-600 dark:text-emerald-400">
                        <Key size={10} /> Your key
                      </span>
                    ) : serverAvailable ? (
                      <span className="ml-auto text-[10px] font-medium normal-case text-subtle">Server</span>
                    ) : null}
                  </div>
                  {items.map(m => (
                    <button
                      key={m.model}
                      type="button"
                      role="option"
                      aria-selected={value === m.model}
                      onClick={() => choose(m.model)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-elevated"
                    >
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5 font-medium">
                          <span className="truncate">{m.label}</span>
                          {m.free && info.pricing === "paid" && <PricingBadge pricing="free" compact />}
                          {m.default && <span className="tag shrink-0 text-[10px]">default</span>}
                          {m.vision && <span className="tag shrink-0 text-[10px]">vision</span>}
                          {m.reasoning && <span className="tag shrink-0 text-[10px]">reasoning</span>}
                        </span>
                        {m.description && <span className="block truncate text-xs text-muted">{m.description}</span>}
                      </span>
                      {value === m.model && <Check size={14} className="shrink-0 text-accent" />}
                    </button>
                  ))}
                  {items.length === 0 && provider === "custom" && (
                    <button
                      type="button"
                      onClick={() => openQuickConnect("custom")}
                      className="flex w-full items-center gap-1.5 rounded-xl px-2.5 py-2 text-left text-xs text-muted hover:bg-elevated hover:text-fg"
                    >
                      <Plus size={12} /> Add custom model IDs in Settings
                    </button>
                  )}
                </div>
              );
            }

            // Unconfigured provider: show header with expand preview + inline Connect button
            const showDivider = index === 0 || groups[index - 1].available;
            return (
              <div key={provider}>
                {showDivider && (
                  <div className="px-2.5 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-subtle">
                    {filter === "free" ? "Free-tier providers (BYOK)" : "Connect more providers (BYOK)"}
                  </div>
                )}
                <div className="mt-0.5 rounded-xl">
                  <div className="flex items-center gap-1.5 rounded-xl px-2 py-1.5 hover:bg-elevated">
                    <button
                      type="button"
                      onClick={() => toggleExpandLocked(provider)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-sm text-fg"
                      aria-expanded={isExpanded}
                    >
                      <ChevronRight size={13} className={`shrink-0 text-subtle transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: info.color }} />
                      <span className="truncate font-medium">{info.label}</span>
                      <span className="shrink-0 text-[11px] text-subtle">({items.length})</span>
                      <PricingBadge pricing={info.pricing} compact />
                    </button>
                    <button
                      type="button"
                      onClick={() => openQuickConnect(provider)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[11px] font-semibold text-accent hover:bg-accent hover:text-accent-fg"
                    >
                      <Key size={11} /> Connect
                    </button>
                  </div>

                  {isExpanded && items.length > 0 && (
                    <div className="mb-1 ml-4 border-l border-line pl-2">
                      {items.slice(0, 12).map(m => (
                        <button
                          key={m.model}
                          type="button"
                          onClick={() => openQuickConnect(provider, m.model)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-muted hover:bg-elevated hover:text-fg"
                        >
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5 font-medium text-fg/80">
                              <span className="truncate">{m.label}</span>
                              {m.free && <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">FREE</span>}
                            </span>
                            {m.description && <span className="block truncate text-[11px] text-subtle">{m.description}</span>}
                          </span>
                          <Lock size={11} className="shrink-0 text-subtle" />
                        </button>
                      ))}
                      {items.length > 12 && (
                        <button
                          type="button"
                          onClick={() => openQuickConnect(provider)}
                          className="w-full px-2 py-1 text-left text-[11px] font-medium text-accent hover:underline"
                        >
                          + {items.length - 12} more models — connect key to unlock all
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Allow typing ANY newly released model ID for a ready provider */}
          {canUseCustomModelId && firstReadyProvider && (
            <button
              type="button"
              onClick={() => choose(customQueryId.includes(":") ? customQueryId : modelRef(firstReadyProvider, customQueryId))}
              className="mt-2 flex w-full items-center gap-2 rounded-xl border border-dashed border-line px-2.5 py-2 text-left text-xs text-fg hover:bg-elevated"
            >
              <Plus size={14} className="shrink-0 text-accent" />
              <span className="min-w-0">
                <span className="block font-medium">Use custom model ID &ldquo;{customQueryId}&rdquo;</span>
                <span className="block text-[11px] text-muted">
                  Send directly via {customQueryId.includes(":") ? customQueryId.split(":")[0] : PROVIDERS[firstReadyProvider].label}
                </span>
              </span>
            </button>
          )}

          {!groups.length && !canUseCustomModelId && (
            <div className="px-3 py-6 text-center text-sm text-muted">
              <p>{filter === "ready" ? "No providers are connected yet." : "No models match."}</p>
              {filter === "ready" && (
                <button
                  type="button"
                  onClick={() => openQuickConnect("gemini")}
                  className="btn-primary mt-3 text-xs"
                >
                  <Key size={13} /> Connect a free key
                </button>
              )}
            </div>
          )}
        </div>

        <Link
          href="/settings"
          onClick={() => setOpen(false)}
          className="border-t border-line px-3 py-2 text-center text-xs font-medium text-accent hover:bg-elevated"
        >
          Manage API keys, custom endpoints &amp; local Ollama
        </Link>
      </PortalPopover>

      {connectModal && (
        <QuickKeyModal
          initialProvider={connectModal.provider}
          pendingModel={connectModal.pendingModel}
          onClose={() => setConnectModal(null)}
          onConnected={(provider, discovered) => {
            if (connectModal.pendingModel) {
              onChange(connectModal.pendingModel);
            } else {
              const first = pickProviderDefaultModel(provider, discovered, models)?.model;
              if (first) onChange(first);
            }
          }}
        />
      )}
    </div>
  );
}
