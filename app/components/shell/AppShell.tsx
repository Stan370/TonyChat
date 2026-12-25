"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GitHub, Grid, Home, MessageSquare, Settings, User, Zap } from "react-feather";
import { useAuth } from "../auth/AuthProvider";
import ThemeToggle from "./ThemeToggle";

export const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/chat", label: "Chats", icon: MessageSquare },
  { href: "/store", label: "Agents", icon: Grid },
  { href: "/usecases", label: "Gallery", icon: Zap },
];

const GITHUB_URL = "https://github.com/Stan370/TonyChat";

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/** Navigation rail on desktop, bottom tab bar with account & theme toggle on mobile. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const { authenticated, user, credentialsEnabled, configuredProviders, openSignInModal } = useAuth();

  return (
    <div className="flex h-dvh overflow-hidden">
      <nav aria-label="Main" className="hidden md:flex w-[68px] shrink-0 flex-col items-center gap-1 border-r border-line/80 bg-surface/75 py-3 backdrop-blur-xl">
        <Link href="/" className="mb-3" aria-label="TonyChat home">
          <Image src="/T_icon.png" alt="TonyChat" width={36} height={36} className="rounded-xl dark:invert" priority />
        </Link>
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`group flex w-14 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-medium transition-all duration-300 ${
                active
                  ? "bg-gradient-to-br from-indigo-500/20 via-fuchsia-500/18 to-sky-500/20 text-indigo-700 shadow-card ring-1 ring-indigo-500/25 dark:text-sky-200 dark:ring-sky-400/25"
                  : "text-muted hover:-translate-y-0.5 hover:bg-gradient-to-br hover:from-sky-500/15 hover:via-fuchsia-500/15 hover:to-amber-500/10 hover:text-fg"
              }`}
            >
              <Icon size={20} />
              {label}
            </Link>
          );
        })}

        <div className="mt-auto flex flex-col items-center gap-1">
          {authenticated && user ? (
            <Link
              href="/account"
              aria-current={isActive(pathname, "/account") ? "page" : undefined}
              aria-label={`Account (${user.name || user.email || "Signed in"})`}
              title={user.name || user.email || "Account"}
              className={`mb-1 flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border transition-all ${
                isActive(pathname, "/account") ? "border-accent ring-2 ring-accent/30" : "border-line hover:border-accent/60"
              }`}
            >
              {user.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.image} alt={user.name || "Avatar"} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
              ) : (
                <span className="text-xs font-semibold text-accent">{(user.name || user.email || "U").charAt(0).toUpperCase()}</span>
              )}
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => openSignInModal("signin")}
              className={`btn-icon ${isActive(pathname, "/account") ? "bg-accent-soft text-accent" : ""}`}
              aria-label="Sign in"
              title={
                credentialsEnabled
                  ? "Sign in or create TonyChat account"
                  : configuredProviders.length === 1
                    ? `Sign in with ${configuredProviders[0] === "google" ? "Google" : "GitHub"}`
                    : "Sign in"
              }
            >
              <User size={18} />
            </button>
          )}
          <Link
            href="/settings"
            aria-current={isActive(pathname, "/settings") ? "page" : undefined}
            className={`btn-icon ${isActive(pathname, "/settings") ? "bg-accent-soft text-accent" : ""}`}
            aria-label="Settings and API keys"
            title="Settings and API keys"
          >
            <Settings size={18} />
          </Link>
          <ThemeToggle />
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="btn-icon" aria-label="TonyChat on GitHub" title="GitHub">
            <GitHub size={18} />
          </a>
        </div>
      </nav>

      <main className="relative flex-1 min-w-0 overflow-hidden pb-14 md:pb-0">{children}</main>

      <nav aria-label="Main" className="md:hidden fixed inset-x-0 bottom-0 z-40 flex h-14 items-center border-t border-line bg-surface/95 px-1 backdrop-blur">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] ${active ? "text-accent" : "text-muted"}`}
            >
              <Icon size={18} />
              {label}
            </Link>
          );
        })}
        <Link
          href="/settings"
          aria-current={isActive(pathname, "/settings") ? "page" : undefined}
          aria-label="Settings"
          className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] ${isActive(pathname, "/settings") ? "text-accent" : "text-muted"}`}
        >
          <Settings size={18} />
          Settings
        </Link>
        <Link
          href="/account"
          aria-current={isActive(pathname, "/account") ? "page" : undefined}
          aria-label="Account"
          className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] ${isActive(pathname, "/account") ? "text-accent" : "text-muted"}`}
        >
          {authenticated && user?.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.image} alt="" className="h-[18px] w-[18px] rounded-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <User size={18} />
          )}
          {authenticated ? "Profile" : "Sign in"}
        </Link>
        <ThemeToggle className="mx-0.5 shrink-0" />
      </nav>
    </div>
  );
}
