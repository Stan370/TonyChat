import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import GitHub from "next-auth/providers/github";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import type { Provider } from "next-auth/providers";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { accounts, sessions, users, verificationTokens } from "@/lib/db/schema";

export type OAuthLoginProvider = "google" | "github";

function googleCredentials() {
  const clientId = process.env.AUTH_GOOGLE_ID?.trim() || process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.AUTH_GOOGLE_SECRET?.trim() || process.env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

function githubCredentials() {
  const clientId = process.env.AUTH_GITHUB_ID?.trim() || process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.AUTH_GITHUB_SECRET?.trim() || process.env.GITHUB_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** OAuth providers configured on this deployment (empty means guest-only mode). */
export function getConfiguredOAuthProviders(): OAuthLoginProvider[] {
  const list: OAuthLoginProvider[] = [];
  if (googleCredentials()) list.push("google");
  if (githubCredentials()) list.push("github");
  return list;
}

export function isAuthConfigured(): boolean {
  return getConfiguredOAuthProviders().length > 0;
}

function buildAuthConfig(): NextAuthConfig {
  const providers: Provider[] = [];
  const google = googleCredentials();
  if (google) {
    providers.push(
      Google({
        clientId: google.clientId,
        clientSecret: google.clientSecret,
      }),
    );
  }
  const github = githubCredentials();
  if (github) {
    providers.push(
      GitHub({
        clientId: github.clientId,
        clientSecret: github.clientSecret,
      }),
    );
  }

  const db = getDb();

  return {
    trustHost: true,
    secret:
      process.env.AUTH_SECRET ||
      process.env.NEXTAUTH_SECRET ||
      (process.env.NODE_ENV === "production" ? undefined : "tonychat-local-dev-secret-change-in-prod"),
    ...(db
      ? {
          adapter: DrizzleAdapter(db, {
            usersTable: users,
            accountsTable: accounts,
            sessionsTable: sessions,
            verificationTokensTable: verificationTokens,
          }),
        }
      : {}),
    session: { strategy: "jwt" },
    providers,
    pages: {
      signIn: "/account",
      error: "/account",
    },
    callbacks: {
      jwt({ token, user }) {
        if (user?.id) {
          token.uid = user.id;
        }
        return token;
      },
      session({ session, token }) {
        if (session.user) {
          session.user.id = String(token.uid ?? token.sub ?? "");
        }
        return session;
      },
    },
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => buildAuthConfig());

export { isDatabaseConfigured };
