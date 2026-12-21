"use client";

import { useState } from "react";
import { AlertTriangle, Eye, EyeOff, Lock, Mail, User } from "react-feather";
import { useAuth } from "./AuthProvider";

export type AuthFormMode = "signin" | "register";

interface CredentialsAuthFormProps {
  initialMode?: AuthFormMode;
  onSuccess?: () => void;
}

export default function CredentialsAuthForm({ initialMode = "signin", onSuccess }: CredentialsAuthFormProps) {
  const { signInWithCredentials, registerAccount } = useAuth();
  const [mode, setMode] = useState<AuthFormMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchMode = (next: AuthFormMode) => {
    setMode(next);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }

    if (mode === "register") {
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
      setBusy(true);
      const res = await registerAccount({ name: name.trim(), email: trimmedEmail, password });
      setBusy(false);
      if (!res.ok) {
        setError(res.message || "Could not create account.");
        return;
      }
      onSuccess?.();
      return;
    }

    if (!password) {
      setError("Please enter your password.");
      return;
    }
    setBusy(true);
    const res = await signInWithCredentials(trimmedEmail, password);
    setBusy(false);
    if (!res.ok) {
      setError(res.message || "Invalid email or password.");
      return;
    }
    onSuccess?.();
  };

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Account mode" className="grid grid-cols-2 rounded-xl border border-line bg-canvas p-1 text-xs font-medium">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signin"}
          onClick={() => switchMode("signin")}
          className={`rounded-lg py-1.5 transition-colors ${
            mode === "signin" ? "bg-surface text-fg shadow-sm" : "text-muted hover:text-fg"
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "register"}
          onClick={() => switchMode("register")}
          className={`rounded-lg py-1.5 transition-colors ${
            mode === "register" ? "bg-surface text-fg shadow-sm" : "text-muted hover:text-fg"
          }`}
        >
          Create account
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        {mode === "register" && (
          <label className="block">
            <span className="mb-1 block text-xs font-medium">Display name</span>
            <div className="relative">
              <User size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
              <input
                type="text"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Your name (optional)"
                className="input pl-9 text-sm"
              />
            </div>
          </label>
        )}

        <label className="block">
          <span className="mb-1 block text-xs font-medium">Email</span>
          <div className="relative">
            <Mail size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="input pl-9 text-sm"
            />
          </div>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium">Password</span>
          <div className="relative">
            <Lock size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={mode === "register" ? 8 : 1}
              maxLength={128}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder={mode === "register" ? "At least 8 characters" : "Enter your password"}
              className="input pl-9 pr-9 text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword(v => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-subtle hover:text-fg"
            >
              {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
        </label>

        {mode === "register" && (
          <label className="block">
            <span className="mb-1 block text-xs font-medium">Confirm password</span>
            <div className="relative">
              <Lock size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="input pl-9 text-sm"
              />
            </div>
          </label>
        )}

        <button type="submit" disabled={busy} className="btn-primary w-full py-2.5 text-sm font-medium">
          {busy
            ? mode === "register"
              ? "Creating account…"
              : "Signing in…"
            : mode === "register"
              ? "Create TonyChat account"
              : "Sign in"}
        </button>
      </form>
    </div>
  );
}
