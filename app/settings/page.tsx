"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Cloud, Download, Lock, Monitor, Moon, Shield, Sun, Upload, User } from "react-feather";
import { useAuth } from "../components/auth/AuthProvider";
import { formatProviderList } from "../components/auth/SignInModal";
import ProviderKeyCard from "../components/settings/ProviderKeyCard";
import TrustModal from "../components/settings/TrustModal";
import {
  deleteAllConversations,
  exportBackupData,
  getProviderKeys,
  importBackupData,
  setKeyStorageMode,
  setProviderKey,
  useConversations,
  useKeyStorageMode,
  useModelCatalog,
  useProviderKeys,
} from "@/lib/agentStore";
import { downloadText } from "@/lib/clipboard";
import { MODEL_PROVIDERS, PROVIDERS, type ModelProvider } from "@/lib/providers";

const FREE_PROVIDERS: ModelProvider[] = MODEL_PROVIDERS.filter(p => PROVIDERS[p].pricing !== "paid" && !PROVIDERS[p].customBaseUrl);
const PAID_PROVIDERS: ModelProvider[] = MODEL_PROVIDERS.filter(p => PROVIDERS[p].pricing === "paid" && !PROVIDERS[p].customBaseUrl);
const LOCAL_AND_CUSTOM: ModelProvider[] = MODEL_PROVIDERS.filter(p => PROVIDERS[p].customBaseUrl);

type Theme = "light" | "dark" | "system";

function applyTheme(theme: Theme) {
  try {
    if (theme === "system") localStorage.removeItem("theme");
    else localStorage.setItem("theme", theme);
  } catch {
    // storage unavailable
  }
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export default function SettingsPage() {
  const { authenticated, user, credentialsEnabled, configuredProviders, cloudSyncEnabled, syncStatus, openSignInModal } = useAuth();
  const keys = useProviderKeys();
  const storageMode = useKeyStorageMode();
  const conversations = useConversations();
  const { serverAvailability, userAvailability, availability } = useModelCatalog();
  const [theme, setTheme] = useState<Theme>("system");
  const [hash, setHash] = useState("");
  const [showTrust, setShowTrust] = useState(false);
  const [backupMessage, setBackupMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("theme");
      setTheme(saved === "dark" || saved === "light" ? saved : "system");
    } catch {
      // ignore
    }
    const update = () => setHash(window.location.hash.slice(1));
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  // Deep links like /settings#groq scroll to that provider and focus its key field.
  useEffect(() => {
    if (!hash) return;
    const section = document.getElementById(hash);
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    section?.querySelector("input")?.focus({ preventScroll: true });
  }, [hash]);

  const userUsable = MODEL_PROVIDERS.filter(p => userAvailability[p]);
  const serverOnlyUsable = availability ? MODEL_PROVIDERS.filter(p => Boolean(serverAvailability?.[p]) && !userAvailability[p]) : [];
  const keyCount = Object.keys(keys).length;

  const handleExport = () => {
    const json = exportBackupData();
    const date = new Date().toISOString().slice(0, 10);
    downloadText(`tonychat-backup-${date}.json`, json, "application/json");
    setBackupMessage({ kind: "ok", text: "Exported chats and custom agents (API keys excluded for safety)." });
  };

  const handleImport = async (file: File) => {
    try {
      const text = await file.text();
      const { agents, conversations: convs } = importBackupData(text);
      setBackupMessage({ kind: "ok", text: `Imported ${convs} chats and ${agents} custom agents.` });
    } catch (error) {
      setBackupMessage({ kind: "error", text: error instanceof Error ? error.message : "Could not read backup file." });
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>

        <section className="card mt-6 flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            {authenticated && user?.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.image} alt={user.name || "Avatar"} className="h-10 w-10 rounded-full border border-line object-cover" referrerPolicy="no-referrer" />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent">
                <User size={18} />
              </div>
            )}
            <div className="text-sm">
              {authenticated && user ? (
                <>
                  <p className="font-semibold">{user.name || user.email}</p>
                  <p className="flex items-center gap-1 text-xs text-muted">
                    <Cloud size={12} className="text-accent" />
                    {cloudSyncEnabled
                      ? syncStatus === "synced"
                        ? "Chats & custom agents synced to cloud · API keys local only"
                        : "Cloud sync active · API keys local only"
                      : "Signed in · Chats saved locally (connect PostgreSQL for cloud sync)"}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold">Guest mode (zero database · local browser only)</p>
                  <p className="text-xs text-muted">
                    {credentialsEnabled
                      ? "Create an optional TonyChat account or sign in to sync chats & custom agents across devices (API keys always stay local)."
                      : cloudSyncEnabled
                        ? `Sign in with ${formatProviderList(configuredProviders)} optionally to sync chats & custom agents across devices (API keys always stay local).`
                        : `Sign in with ${formatProviderList(configuredProviders)} optionally to save your TonyChat profile & session (API keys always stay local).`}
                  </p>
                </>
              )}
            </div>
          </div>
          {authenticated ? (
            <Link href="/account" className="btn-secondary text-xs">
              Manage account
            </Link>
          ) : (
            <div className="flex items-center gap-2">
              {credentialsEnabled && (
                <button type="button" onClick={() => openSignInModal("register")} className="btn-secondary text-xs">
                  Create account
                </button>
              )}
              <button type="button" onClick={() => openSignInModal("signin")} className="btn-primary text-xs">
                {credentialsEnabled
                  ? "Sign in"
                  : configuredProviders.length === 1
                    ? `Sign in with ${configuredProviders[0] === "google" ? "Google" : "GitHub"}`
                    : "Sign in"}
              </button>
            </div>
          )}
        </section>

        <section className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Model providers (OAuth &amp; BYOK)</h2>
            <button
              type="button"
              onClick={() => setShowTrust(true)}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <Shield size={12} /> Verify Zero-Trust &amp; Build Source →
            </button>
          </div>
          <p className="mt-1 text-sm text-muted">
            Bring your own key — including free tiers from Google Gemini, OpenRouter, Groq &amp; Mistral (no credit card). With{" "}
            <b>Direct from browser</b> enabled, requests go straight to the provider and your key never touches TonyChat&apos;s server. Providers that
            block browser CORS (OpenAI, DeepSeek, xAI, Zhipu GLM, SiliconFlow) use a stateless server proxy that never logs or stores keys.
          </p>

          <div className="mt-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
            {availability === null && userUsable.length === 0 ? (
              <span className="text-muted">Checking which providers are ready…</span>
            ) : userUsable.length > 0 ? (
              <span>
                Ready to chat with your keys: <b>{userUsable.map(p => PROVIDERS[p].label).join(", ")}</b>
                {serverOnlyUsable.length > 0 && (
                  <span className="text-muted"> (server also provides {serverOnlyUsable.map(p => PROVIDERS[p].label).join(", ")})</span>
                )}
                .{" "}
                <Link href="/" className="font-medium text-accent hover:underline">
                  Start a chat
                </Link>
              </span>
            ) : serverOnlyUsable.length > 0 ? (
              <span>
                Ready on this server: <b>{serverOnlyUsable.map(p => PROVIDERS[p].label).join(", ")}</b>.{" "}
                <Link href="/" className="font-medium text-accent hover:underline">
                  Start a chat
                </Link>
              </span>
            ) : (
              <span>
                No provider is connected yet. Quickest free start: grab a <b>Google Gemini</b> or <b>OpenRouter</b> key (~1 min, no card) and paste it below.
              </span>
            )}
          </div>

          <div className="mt-4 space-y-3">
            <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-subtle">Free and free-tier providers (No credit card)</h3>
            {FREE_PROVIDERS.map(provider => (
              <ProviderKeyCard
                key={provider}
                provider={provider}
                entry={keys[provider]}
                serverReady={Boolean(serverAvailability?.[provider])}
                highlighted={hash === provider}
              />
            ))}

            <h3 className="mb-2 mt-7 text-xs font-semibold uppercase tracking-wide text-subtle">Paid frontier providers</h3>
            {PAID_PROVIDERS.map(provider => (
              <ProviderKeyCard
                key={provider}
                provider={provider}
                entry={keys[provider]}
                serverReady={Boolean(serverAvailability?.[provider])}
                highlighted={hash === provider}
              />
            ))}

            <h3 className="mb-2 mt-7 text-xs font-semibold uppercase tracking-wide text-subtle">Local models &amp; custom OpenAI-compatible endpoints</h3>
            {LOCAL_AND_CUSTOM.map(provider => (
              <ProviderKeyCard
                key={provider}
                provider={provider}
                entry={keys[provider]}
                serverReady={Boolean(serverAvailability?.[provider])}
                highlighted={hash === provider}
              />
            ))}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="text-lg font-semibold">Key storage privacy</h2>
          <p className="mt-1 text-sm text-muted">Choose how long API keys remain saved in this browser.</p>
          <div className="mt-3 inline-flex rounded-xl bg-elevated p-1" role="radiogroup" aria-label="Key storage mode">
            {(
              [
                ["local", "Remember (localStorage)"],
                ["session", "Session only (cleared on tab close)"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={storageMode === mode}
                onClick={() => setKeyStorageMode(mode)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  storageMode === mode ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
                }`}
              >
                {mode === "session" && <Lock size={13} />}
                {label}
              </button>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="text-lg font-semibold">Appearance</h2>
          <div className="mt-3 inline-flex rounded-xl bg-elevated p-1" role="radiogroup" aria-label="Theme">
            {(
              [
                ["light", "Light", Sun],
                ["dark", "Dark", Moon],
                ["system", "System", Monitor],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={theme === value}
                onClick={() => {
                  setTheme(value);
                  applyTheme(value);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  theme === value ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
                }`}
              >
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="text-lg font-semibold">Backup &amp; your data</h2>
          <p className="mt-1 text-sm text-muted">
            In guest mode, chats, custom agents and API keys live strictly in this browser with zero database (signing in optionally syncs chats &amp;
            agents while API keys remain local only). Export a JSON backup anytime — API keys are never included.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={handleExport}>
              <Download size={14} /> Export backup (JSON)
            </button>
            <button type="button" className="btn-secondary" onClick={() => importRef.current?.click()}>
              <Upload size={14} /> Import backup
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) handleImport(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="btn-secondary"
              disabled={!conversations.length}
              onClick={() => {
                if (window.confirm(`Delete all ${conversations.length} chats in this browser? This can't be undone.`)) deleteAllConversations();
              }}
            >
              Delete all chats ({conversations.length})
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={!keyCount}
              onClick={() => {
                if (!window.confirm("Remove all API keys and endpoints saved in this browser?")) return;
                for (const provider of Object.keys(getProviderKeys()) as ModelProvider[]) setProviderKey(provider, null);
              }}
            >
              Remove all keys ({keyCount})
            </button>
          </div>
          {backupMessage && (
            <p className={`mt-2 text-xs ${backupMessage.kind === "error" ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
              {backupMessage.text}
            </p>
          )}
        </section>
      </div>
      {showTrust && <TrustModal onClose={() => setShowTrust(false)} />}
    </div>
  );
}
