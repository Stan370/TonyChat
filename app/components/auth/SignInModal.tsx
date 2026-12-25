"use client";

import { useState } from "react";
import { Cloud, GitHub, RefreshCw, Shield, X } from "react-feather";
import Modal from "../ui/Modal";
import { useAuth, type OAuthProviderId } from "./AuthProvider";
import CredentialsAuthForm, { type AuthFormMode } from "./CredentialsAuthForm";

/** Official multicolor Google "G" mark. */
export function GoogleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.45 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.25 14.27a7.2 7.2 0 0 1 0-4.54v-3.1H1.25a12 12 0 0 0 0 10.74l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.25 6.63l4 3.1C6.2 6.88 8.86 4.76 12 4.76Z"
      />
    </svg>
  );
}

export function formatProviderList(providers: OAuthProviderId[]): string {
  const names = providers.map(p => (p === "google" ? "Google" : "GitHub"));
  if (names.length === 0) return "an account";
  if (names.length === 1) return names[0];
  return `${names[0]} or ${names[1]}`;
}

interface SignInModalProps {
  initialMode?: AuthFormMode;
  onClose: () => void;
}

export default function SignInModal({ initialMode = "signin", onClose }: SignInModalProps) {
  const { loading, credentialsEnabled, configuredProviders, cloudSyncEnabled, signInWithProvider } = useAuth();
  const [busy, setBusy] = useState<OAuthProviderId | null>(null);

  const handleSignIn = async (provider: OAuthProviderId) => {
    setBusy(provider);
    try {
      await signInWithProvider(provider);
    } catch {
      setBusy(null);
    }
  };

  const hasAnyAuth = credentialsEnabled || configuredProviders.length > 0;
  const providerLabel = formatProviderList(configuredProviders);

  return (
    <Modal onClose={onClose} label="TonyChat Account" size="sm">
      <div className="flex max-h-[88dvh] flex-col">
        <header className="flex shrink-0 items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-base font-semibold">TonyChat Account</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon">
            <X size={16} />
          </button>
        </header>

        <div className="space-y-4 overflow-y-auto px-5 py-5">
          <p className="text-sm text-muted">
            {credentialsEnabled
              ? "Guest mode runs with zero database in your browser. Sign in or create an optional TonyChat account to sync chats, custom agents & favorites across devices."
              : cloudSyncEnabled
                ? `Guest mode runs with zero database in your browser. Sign in with ${providerLabel} optionally to sync chats, custom agents & favorites across devices.`
                : `Guest mode runs with zero database in your browser. Sign in with ${providerLabel} optionally to save your TonyChat profile and session.`}
          </p>

          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-canvas py-5 text-xs text-muted">
              <RefreshCw size={14} className="animate-spin text-accent" />
              Checking available sign-in options…
            </div>
          ) : hasAnyAuth ? (
            <div className="space-y-4">
              {credentialsEnabled && <CredentialsAuthForm initialMode={initialMode} onSuccess={onClose} />}

              {credentialsEnabled && configuredProviders.length > 0 && (
                <div className="relative flex items-center py-0.5 text-[11px] text-subtle">
                  <div className="flex-1 border-t border-line" />
                  <span className="px-2.5 uppercase tracking-wide">or continue with</span>
                  <div className="flex-1 border-t border-line" />
                </div>
              )}

              {configuredProviders.length > 0 && (
                <div className="space-y-2">
                  {configuredProviders.includes("google") && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => handleSignIn("google")}
                      className="btn-secondary w-full py-2.5 text-sm font-medium"
                    >
                      <GoogleIcon size={17} />
                      {busy === "google" ? "Redirecting to Google…" : "Continue with Google"}
                    </button>
                  )}
                  {configuredProviders.includes("github") && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => handleSignIn("github")}
                      className="btn-secondary w-full py-2.5 text-sm font-medium"
                    >
                      <GitHub size={17} />
                      {busy === "github" ? "Redirecting to GitHub…" : "Continue with GitHub"}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-line bg-canvas p-3.5 text-xs leading-5 text-muted">
              <p className="font-semibold text-fg">Guest mode is active on this deployment</p>
              <p className="mt-1">
                Account registration hasn&apos;t been enabled by the operator yet. You can still use every model and agent locally in your browser with full
                BYOK support.
              </p>
              <details className="mt-2 border-t border-line pt-2">
                <summary className="cursor-pointer font-medium text-accent hover:underline">Self-hoster setup guide</summary>
                <p className="mt-1.5 text-[11px] leading-4">
                  Set <code className="rounded bg-elevated px-1 py-0.5 font-mono">AUTH_SECRET</code> and{" "}
                  <code className="rounded bg-elevated px-1 py-0.5 font-mono">DATABASE_URL</code> (then run{" "}
                  <code className="rounded bg-elevated px-1 py-0.5 font-mono">npm run db:migrate</code>) for native TonyChat accounts &amp; cloud sync, plus
                  optional <code className="rounded bg-elevated px-1 py-0.5 font-mono">AUTH_GOOGLE_ID</code> /{" "}
                  <code className="rounded bg-elevated px-1 py-0.5 font-mono">AUTH_GOOGLE_SECRET</code>.
                </p>
              </details>
            </div>
          )}

          <div className="space-y-2 rounded-2xl border border-line bg-canvas p-3.5 text-xs text-muted">
            <div className="flex items-start gap-2">
              <Shield size={14} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                <b className="text-fg">Zero-Trust BYOK preserved:</b> Guest mode uses zero database. Even with optional cloud sync enabled, your LLM API keys stay
                strictly local in this browser and are <b>never</b> uploaded to any database.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Cloud size={14} className="mt-0.5 shrink-0 text-accent" />
              <span>
                {cloudSyncEnabled
                  ? "Existing local chats and custom agents will merge automatically when you sign in."
                  : "Sign in saves your account session; connecting a PostgreSQL database also unlocks cross-device cloud sync."}
              </span>
            </div>
          </div>
        </div>

        <footer className="flex shrink-0 justify-end border-t border-line px-5 py-3">
          <button type="button" onClick={onClose} className="btn-ghost text-xs">
            Continue as guest
          </button>
        </footer>
      </div>
    </Modal>
  );
}
