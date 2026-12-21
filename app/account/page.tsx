"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle, ChevronRight, Cloud, GitHub, LogOut, RefreshCw, Shield, Trash2, User } from "react-feather";
import { useAuth, type OAuthProviderId } from "../components/auth/AuthProvider";
import { formatProviderList, GoogleIcon } from "../components/auth/SignInModal";
import ModelSelect from "../components/ModelSelect";
import { saveModel, useAgents, useConversations, useFavorites, useModelCatalog } from "@/lib/agentStore";

export default function AccountPage() {
  return (
    <Suspense fallback={<div className="h-full bg-canvas" />}>
      <AccountContent />
    </Suspense>
  );
}

const AUTH_ERRORS: Record<string, string> = {
  OAuthSignin: "Could not start sign-in with the OAuth provider. Check the provider configuration.",
  OAuthCallback: "The OAuth callback failed. Verify your authorized redirect URI matches this deployment.",
  OAuthCallbackError: "The OAuth provider returned an error during sign-in. Please try again.",
  OAuthAccountNotLinked: "This email is already associated with another sign-in provider. Sign in with the original provider.",
  AccountNotLinked: "This email is already associated with another sign-in provider. Sign in with the original provider.",
  AccessDenied: "Sign-in was canceled or denied.",
  MissingCSRF: "Your sign-in session token expired. Please refresh the page and try again.",
  Configuration:
    "Sign-in verification failed or expired (cookies may have been blocked across the OAuth redirect). Please allow cookies for this site and try again.",
};

function AccountContent() {
  const params = useSearchParams();
  const authError = params.get("error");

  const {
    loading,
    authenticated,
    user,
    profile,
    linkedProviders,
    configuredProviders,
    cloudSyncEnabled,
    syncStatus,
    lastSyncedAt,
    signInWithProvider,
    signOutAccount,
    syncNow,
    updateProfile,
    deleteAccount,
    refresh,
  } = useAuth();

  useEffect(() => {
    refresh();
  }, [refresh]);

  const conversations = useConversations();
  const agents = useAgents();
  const favorites = useFavorites();
  const catalog = useModelCatalog();
  const customAgentCount = agents.filter(a => a.custom).length;

  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [preferredModel, setPreferredModel] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [oauthBusy, setOauthBusy] = useState<OAuthProviderId | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setName(user?.name ?? "");
    setBio(profile?.bio ?? "");
    setPreferredModel(profile?.preferredModel ?? "");
  }, [user?.name, profile?.bio, profile?.preferredModel]);

  const handleOAuth = async (provider: OAuthProviderId) => {
    setOauthBusy(provider);
    try {
      await signInWithProvider(provider, "/account");
    } catch {
      setOauthBusy(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    const res = await updateProfile({ name, bio, preferredModel });
    setSaving(false);
    if (res.ok) {
      if (preferredModel) saveModel(preferredModel);
      setSaveMsg({ kind: "ok", text: "Profile updated." });
    } else {
      setSaveMsg({ kind: "error", text: res.message || "Could not update profile." });
    }
  };

  const handleDelete = async () => {
    const confirmed = window.confirm(
      "Permanently delete your TonyChat account and all cloud-synced conversations, custom agents, and favorites? This cannot be undone.",
    );
    if (!confirmed) return;
    setDeleting(true);
    const res = await deleteAccount();
    if (!res.ok) {
      setDeleting(false);
      setSaveMsg({ kind: "error", text: res.message || "Could not delete account." });
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-canvas text-sm text-muted">
        Loading account…
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight">Account</h1>
        <p className="mt-1 text-sm text-muted">
          Optional sign-in for profile &amp; cross-device sync. Your LLM API keys always stay strictly in your browser.
        </p>

        {authError && (
          <div className="mt-5 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{AUTH_ERRORS[authError] ?? `Sign-in error: ${authError}`}</span>
          </div>
        )}

        {!authenticated ? (
          <section className="card mt-6 p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <User size={22} />
              </div>
              <div>
                <h2 className="text-lg font-semibold">Sign in to TonyChat</h2>
                <p className="text-sm text-muted">
                  {cloudSyncEnabled
                    ? `Sign in with ${formatProviderList(configuredProviders)} to keep your profile, chats, custom agents & favorites in sync across devices.`
                    : `Sign in with ${formatProviderList(configuredProviders)} to save your TonyChat profile and session. Signing in is always optional.`}
                </p>
              </div>
            </div>

            {configuredProviders.length > 0 ? (
              <div className={`mt-5 grid gap-2.5 ${configuredProviders.length > 1 ? "sm:grid-cols-2" : "max-w-sm"}`}>
                {configuredProviders.includes("google") && (
                  <button
                    type="button"
                    disabled={oauthBusy !== null}
                    onClick={() => handleOAuth("google")}
                    className="btn-secondary w-full py-2.5 text-sm font-medium"
                  >
                    <GoogleIcon size={17} />
                    {oauthBusy === "google" ? "Redirecting to Google…" : "Continue with Google"}
                  </button>
                )}
                {configuredProviders.includes("github") && (
                  <button
                    type="button"
                    disabled={oauthBusy !== null}
                    onClick={() => handleOAuth("github")}
                    className="btn-secondary w-full py-2.5 text-sm font-medium"
                  >
                    <GitHub size={17} />
                    {oauthBusy === "github" ? "Redirecting to GitHub…" : "Continue with GitHub"}
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-5 space-y-2 rounded-2xl border border-line bg-canvas p-4 text-xs leading-5 text-muted">
                <p className="font-semibold text-fg">Guest mode is active on this deployment</p>
                <p>
                  Sign-in isn&apos;t enabled on this server yet. You can continue using TonyChat right away — your chats and custom agents stay saved in this
                  browser, and you can export JSON backups anytime in Settings.
                </p>
                <details className="pt-1">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-medium text-accent hover:underline">
                    <ChevronRight size={12} /> Self-hosting admin setup
                  </summary>
                  <p className="mt-1.5 rounded-xl bg-surface p-2.5 text-[11px] leading-5">
                    Set <code className="font-mono">AUTH_SECRET</code>, <code className="font-mono">AUTH_GOOGLE_ID</code>, and{" "}
                    <code className="font-mono">AUTH_GOOGLE_SECRET</code> (plus <code className="font-mono">DATABASE_URL</code> +{" "}
                    <code className="font-mono">npm run db:push</code> for cloud sync) in your server environment.
                  </p>
                </details>
              </div>
            )}

            <div className="mt-5 grid gap-3 rounded-2xl border border-line bg-canvas p-4 text-xs text-muted sm:grid-cols-2">
              <div className="flex items-start gap-2">
                <Shield size={14} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <b className="text-fg">Zero-Trust BYOK untouched:</b> API keys live strictly in browser storage and are never persisted in Postgres.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Cloud size={14} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <b className="text-fg">Guest mode always works:</b> You currently have {conversations.length} local chat
                  {conversations.length === 1 ? "" : "s"} and {customAgentCount} custom agent{customAgentCount === 1 ? "" : "s"}
                  {cloudSyncEnabled ? " — signing in merges them automatically." : " saved locally in this browser."}
                </span>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <Link href="/" className="btn-ghost text-xs">
                Continue as guest →
              </Link>
            </div>
          </section>
        ) : (
          <div className="mt-6 space-y-6">
            {/* Profile overview */}
            <section className="card p-6">
              <div className="flex flex-wrap items-center gap-4">
                {user?.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.image}
                    alt={user.name || "User avatar"}
                    className="h-16 w-16 rounded-2xl border border-line object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-soft text-xl font-semibold text-accent">
                    {(user?.name || user?.email || "U").charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-xl font-semibold">{user?.name || "TonyChat User"}</h2>
                  {user?.email && <p className="truncate text-sm text-muted">{user.email}</p>}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {linkedProviders.map(p => (
                      <span key={p} className="inline-flex items-center gap-1 rounded-md bg-elevated px-2 py-0.5 font-medium capitalize text-fg">
                        {p === "google" ? <GoogleIcon size={11} /> : p === "github" ? <GitHub size={11} /> : null}
                        {p}
                      </span>
                    ))}
                    {profile?.createdAt && (
                      <span className="text-subtle">Joined {new Date(profile.createdAt).toLocaleDateString()}</span>
                    )}
                  </div>
                </div>
                <button type="button" onClick={signOutAccount} className="btn-secondary text-xs">
                  <LogOut size={14} /> Sign out
                </button>
              </div>

              {/* Editable profile fields (requires DB) */}
              {cloudSyncEnabled && (
                <form onSubmit={handleSaveProfile} className="mt-6 space-y-4 border-t border-line pt-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium">Display name</span>
                      <input className="input" value={name} onChange={e => setName(e.target.value)} maxLength={80} placeholder="Your name" />
                    </label>
                    <div>
                      <span className="mb-1 block text-xs font-medium">Preferred default model</span>
                      <ModelSelect
                        value={preferredModel}
                        onChange={setPreferredModel}
                        catalog={catalog}
                        autoLabel="No preference"
                        autoHint="Auto (agent's choice)"
                      />
                    </div>
                  </div>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium">Bio</span>
                    <textarea
                      className="input min-h-[76px]"
                      value={bio}
                      onChange={e => setBio(e.target.value)}
                      maxLength={300}
                      placeholder="Short note about your role or projects (optional)"
                    />
                  </label>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {saveMsg ? (
                      <span className={`text-xs ${saveMsg.kind === "error" ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                        {saveMsg.text}
                      </span>
                    ) : (
                      <span className="text-xs text-subtle">Saved to your PostgreSQL account profile.</span>
                    )}
                    <button type="submit" disabled={saving} className="btn-primary text-xs">
                      {saving ? "Saving…" : "Save profile"}
                    </button>
                  </div>
                </form>
              )}
            </section>

            {/* Cloud Sync Status */}
            <section className="card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    <Cloud size={17} className="text-accent" /> Cloud sync
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    {cloudSyncEnabled
                      ? `${conversations.length} chats · ${customAgentCount} custom agents · ${favorites.length} favorites`
                      : "Signed in with local storage — connect a PostgreSQL database to unlock cross-device cloud sync."}
                  </p>
                </div>
                {cloudSyncEnabled && (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-elevated px-2.5 py-1 text-xs text-muted">
                      {syncStatus === "syncing" ? (
                        <>
                          <RefreshCw size={11} className="animate-spin text-accent" /> Syncing…
                        </>
                      ) : syncStatus === "synced" ? (
                        <>
                          <CheckCircle size={11} className="text-emerald-600 dark:text-emerald-400" /> Synced
                          {lastSyncedAt && ` · ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
                        </>
                      ) : syncStatus === "error" ? (
                        <span className="text-red-600 dark:text-red-400">Sync error</span>
                      ) : (
                        "Ready"
                      )}
                    </span>
                    <button type="button" onClick={syncNow} disabled={syncStatus === "syncing"} className="btn-secondary px-3 py-1.5 text-xs">
                      <RefreshCw size={12} /> Sync now
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5 text-xs text-muted">
                <Shield size={14} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <b className="text-fg">API keys are never synced to the cloud.</b> Manage your provider keys &amp; OpenRouter OAuth independently on each
                  device in{" "}
                  <Link href="/settings" className="font-medium text-accent hover:underline">
                    Settings
                  </Link>
                  .
                </span>
              </div>
            </section>

            {/* Danger zone */}
            {cloudSyncEnabled && (
              <section className="card border-red-200 p-6 dark:border-red-900/50">
                <h2 className="text-base font-semibold text-red-600 dark:text-red-400">Danger zone</h2>
                <p className="mt-1 text-xs text-muted">
                  Permanently delete your account, OAuth links, and all cloud-synced chats, custom agents, and favorites from the database.
                </p>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="btn-secondary mt-3 border-red-300 text-xs text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 size={13} /> {deleting ? "Deleting account…" : "Delete account & cloud data"}
                </button>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
