"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { signIn as nextAuthSignIn, signOut as nextAuthSignOut } from "next-auth/react";
import SignInModal from "./SignInModal";
import type { AuthFormMode } from "./CredentialsAuthForm";
import {
  applySyncedSnapshot,
  getLocalSyncSnapshot,
  registerCloudSyncSink,
  type CloudSyncSink,
} from "@/lib/agentStore";
import type { SyncSnapshot } from "@/lib/syncMerge";

export type OAuthProviderId = "google" | "github";
export type SyncStatus = "idle" | "syncing" | "synced" | "error" | "disabled";

export interface AccountUser {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
}

export interface AccountProfile {
  bio: string | null;
  preferredModel: string | null;
  createdAt: string | null;
}

interface AccountResponse {
  authenticated: boolean;
  user: AccountUser | null;
  profile: AccountProfile | null;
  linkedProviders: string[];
  hasPassword: boolean;
  configuredProviders: OAuthProviderId[];
  credentialsEnabled: boolean;
  cloudSyncEnabled: boolean;
}

interface AuthContextValue {
  loading: boolean;
  authenticated: boolean;
  user: AccountUser | null;
  profile: AccountProfile | null;
  linkedProviders: string[];
  hasPassword: boolean;
  configuredProviders: OAuthProviderId[];
  credentialsEnabled: boolean;
  cloudSyncEnabled: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  signInWithProvider: (provider: OAuthProviderId, redirectTo?: string) => Promise<void>;
  signInWithCredentials: (email: string, password: string) => Promise<{ ok: boolean; message?: string }>;
  registerAccount: (payload: { name: string; email: string; password: string }) => Promise<{ ok: boolean; message?: string }>;
  updatePassword: (payload: { currentPassword?: string; newPassword: string }) => Promise<{ ok: boolean; mode?: "set" | "updated"; message?: string }>;
  signOutAccount: () => Promise<void>;
  syncNow: () => Promise<boolean>;
  updateProfile: (patch: { name?: string; bio?: string; preferredModel?: string }) => Promise<{ ok: boolean; message?: string }>;
  deleteAccount: () => Promise<{ ok: boolean; message?: string }>;
  openSignInModal: (mode?: AuthFormMode) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>.");
  return ctx;
}

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<AccountResponse>({
    authenticated: false,
    user: null,
    profile: null,
    linkedProviders: [],
    hasPassword: false,
    configuredProviders: [],
    credentialsEnabled: false,
    cloudSyncEnabled: false,
  });
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [showSignInModal, setShowSignInModal] = useState(false);
  const [signInModalMode, setSignInModalMode] = useState<AuthFormMode>("signin");

  const syncedUserIdRef = useRef<string | null>(null);
  const convTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const fetchAccount = useCallback(async (opts?: { showLoading?: boolean }) => {
    if (opts?.showLoading) setLoading(true);
    try {
      const res = await fetch("/api/account", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as AccountResponse;
        setAccount(data);
        if (!data.cloudSyncEnabled) setSyncStatus("disabled");
      }
    } catch {
      // Offline or unavailable: fall back cleanly to guest local mode.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAccount();
  }, [fetchAccount]);

  const syncNow = useCallback(async (): Promise<boolean> => {
    if (!account.authenticated || !account.cloudSyncEnabled) return false;
    setSyncStatus("syncing");
    try {
      const local = getLocalSyncSnapshot();
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(local),
      });
      if (!res.ok) {
        setSyncStatus("error");
        return false;
      }
      const merged = (await res.json()) as SyncSnapshot;
      applySyncedSnapshot(merged);
      setSyncStatus("synced");
      setLastSyncedAt(new Date().toISOString());
      return true;
    } catch {
      setSyncStatus("error");
      return false;
    }
  }, [account.authenticated, account.cloudSyncEnabled]);

  // Wire background delta sync whenever an authenticated user has cloud sync enabled.
  useEffect(() => {
    if (!account.authenticated || !account.cloudSyncEnabled || !account.user?.id) {
      registerCloudSyncSink(null);
      syncedUserIdRef.current = null;
      return;
    }

    const userId = account.user.id;
    const timers = convTimersRef.current;

    const sink: CloudSyncSink = {
      upsertAgent: agent => {
        fetch(`/api/sync/agents/${encodeURIComponent(agent.id)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(agent),
        })
          .then(res => {
            if (res.ok) {
              setSyncStatus("synced");
              setLastSyncedAt(new Date().toISOString());
            }
          })
          .catch(() => setSyncStatus("error"));
      },
      deleteAgent: id => {
        fetch(`/api/sync/agents/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => setSyncStatus("error"));
      },
      setFavorites: favorites => {
        fetch("/api/sync/favorites", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ favorites }),
        }).catch(() => setSyncStatus("error"));
      },
      upsertConversation: (conversation, messages) => {
        // Debounce per conversation so rapid updates coalesce cleanly.
        const existing = timers.get(conversation.id);
        if (existing) clearTimeout(existing);
        timers.set(
          conversation.id,
          setTimeout(() => {
            timers.delete(conversation.id);
            fetch(`/api/sync/conversations/${encodeURIComponent(conversation.id)}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ conversation, ...(messages ? { messages } : {}) }),
            })
              .then(res => {
                if (res.ok) {
                  setSyncStatus("synced");
                  setLastSyncedAt(new Date().toISOString());
                }
              })
              .catch(() => setSyncStatus("error"));
          }, 400),
        );
      },
      deleteConversation: id => {
        const existing = timers.get(id);
        if (existing) {
          clearTimeout(existing);
          timers.delete(id);
        }
        fetch(`/api/sync/conversations/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => setSyncStatus("error"));
      },
    };

    registerCloudSyncSink(sink);

    if (syncedUserIdRef.current !== userId) {
      syncedUserIdRef.current = userId;
      syncNow();
    }

    return () => {
      registerCloudSyncSink(null);
      timers.forEach(t => clearTimeout(t));
      timers.clear();
    };
  }, [account.authenticated, account.cloudSyncEnabled, account.user?.id, syncNow]);

  const signInWithProvider = useCallback(async (provider: OAuthProviderId, redirectTo?: string) => {
    let target = redirectTo;
    if (!target && typeof window !== "undefined") {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete("error");
      nextUrl.searchParams.delete("code");
      target = `${nextUrl.pathname}${nextUrl.search}`;
    }
    await nextAuthSignIn(provider, { redirectTo: target || "/" });
  }, []);

  const signInWithCredentials = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; message?: string }> => {
      try {
        const res = await nextAuthSignIn("credentials", {
          email: email.trim().toLowerCase(),
          password,
          redirect: false,
        });
        if (!res || res.error) {
          return { ok: false, message: "Invalid email or password." };
        }
        await fetchAccount();
        return { ok: true };
      } catch {
        return { ok: false, message: "Could not sign in right now. Please try again." };
      }
    },
    [fetchAccount],
  );

  const registerAccount = useCallback(
    async (payload: { name: string; email: string; password: string }): Promise<{ ok: boolean; message?: string }> => {
      try {
        const res = await fetch("/api/account/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          return { ok: false, message: data?.message || "Could not create account." };
        }
        const login = await signInWithCredentials(payload.email, payload.password);
        if (!login.ok) {
          return { ok: false, message: "Account created! Please switch to Sign in with your email and password." };
        }
        return { ok: true };
      } catch {
        return { ok: false, message: "Network error while creating account." };
      }
    },
    [signInWithCredentials],
  );

  const updatePassword = useCallback(
    async (payload: { currentPassword?: string; newPassword: string }): Promise<{ ok: boolean; mode?: "set" | "updated"; message?: string }> => {
      try {
        const res = await fetch("/api/account/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          return { ok: false, message: data?.message || "Could not update password." };
        }
        await fetchAccount();
        return { ok: true, mode: data?.mode };
      } catch {
        return { ok: false, message: "Network error while updating password." };
      }
    },
    [fetchAccount],
  );

  const signOutAccount = useCallback(async () => {
    registerCloudSyncSink(null);
    await nextAuthSignOut({ redirectTo: "/" });
  }, []);

  const updateProfile = useCallback(
    async (patch: { name?: string; bio?: string; preferredModel?: string }) => {
      try {
        const res = await fetch("/api/account", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) return { ok: false, message: data?.message || "Could not update profile." };
        await fetchAccount();
        return { ok: true };
      } catch {
        return { ok: false, message: "Network error while saving profile." };
      }
    },
    [fetchAccount],
  );

  const deleteAccount = useCallback(async () => {
    try {
      const res = await fetch("/api/account", { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) return { ok: false, message: data?.message || "Could not delete account." };
      registerCloudSyncSink(null);
      await nextAuthSignOut({ redirectTo: "/" });
      return { ok: true };
    } catch {
      return { ok: false, message: "Network error while deleting account." };
    }
  }, []);

  const openSignInModal = useCallback(
    (mode: AuthFormMode = "signin") => {
      setSignInModalMode(mode);
      setShowSignInModal(true);
      void fetchAccount({ showLoading: !account.credentialsEnabled && account.configuredProviders.length === 0 });
    },
    [account.configuredProviders.length, account.credentialsEnabled, fetchAccount],
  );

  const refresh = useCallback(() => fetchAccount(), [fetchAccount]);

  return (
    <AuthContext.Provider
      value={{
        loading,
        authenticated: account.authenticated,
        user: account.user,
        profile: account.profile,
        linkedProviders: account.linkedProviders,
        hasPassword: account.hasPassword,
        configuredProviders: account.configuredProviders,
        credentialsEnabled: account.credentialsEnabled,
        cloudSyncEnabled: account.cloudSyncEnabled,
        syncStatus,
        lastSyncedAt,
        signInWithProvider,
        signInWithCredentials,
        registerAccount,
        updatePassword,
        signOutAccount,
        syncNow,
        updateProfile,
        deleteAccount,
        openSignInModal,
        refresh,
      }}
    >
      {children}
      {showSignInModal && <SignInModal initialMode={signInModalMode} onClose={() => setShowSignInModal(false)} />}
    </AuthContext.Provider>
  );
}
