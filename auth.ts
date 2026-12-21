import type { NextRequest } from "next/server";
import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import GitHub from "next-auth/providers/github";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { eq } from "drizzle-orm";
import type { Provider } from "next-auth/providers";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { accounts, sessions, users, verificationTokens } from "@/lib/db/schema";
import { validateEmail, verifyPassword } from "@/lib/server/password";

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

export function isCredentialsAuthEnabled(): boolean {
  return isDatabaseConfigured();
}

export function isAuthConfigured(): boolean {
  return isCredentialsAuthEnabled() || getConfiguredOAuthProviders().length > 0;
}

function buildAuthConfig(req?: NextRequest): NextAuthConfig {
  const providers: Provider[] = [];
  const db = getDb();

  if (db) {
    providers.push(
      Credentials({
        id: "credentials",
        name: "TonyChat Account",
        credentials: {
          email: { label: "Email", type: "email" },
          password: { label: "Password", type: "password" },
        },
        async authorize(credentials) {
          const emailCheck = validateEmail(credentials?.email);
          const password = typeof credentials?.password === "string" ? credentials.password : "";
          if (!emailCheck.ok || !password) return null;

          const activeDb = getDb();
          if (!activeDb) return null;

          const [row] = await activeDb.select().from(users).where(eq(users.email, emailCheck.email)).limit(1);
          if (!row?.passwordHash) return null;

          const valid = await verifyPassword(password, row.passwordHash);
          if (!valid) return null;

          return {
            id: row.id,
            name: row.name,
            email: row.email,
            image: row.image,
          };
        },
      }),
    );
  }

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

  const isHttps =
    req?.nextUrl?.protocol === "https:" ||
    req?.headers?.get("x-forwarded-proto") === "https" ||
    (process.env.NODE_ENV === "production" && process.env.VERCEL === "1");

  return {
    trustHost: true,
    secret:
      process.env.AUTH_SECRET?.trim() ||
      process.env.NEXTAUTH_SECRET?.trim() ||
      (process.env.NODE_ENV === "production" ? undefined : "tonychat-local-dev-secret-change-in-prod"),
    // Use SameSite=None; Secure on HTTPS OAuth handshake cookies so strict browsers and
    // cross-site redirects from Google/GitHub do not drop the PKCE verifier cookie.
    ...(isHttps
      ? {
          cookies: {
            pkceCodeVerifier: {
              name: "__Secure-authjs.pkce.code_verifier",
              options: {
                httpOnly: true,
                sameSite: "none",
                path: "/",
                secure: true,
                maxAge: 60 * 15,
              },
            },
            state: {
              name: "__Secure-authjs.state",
              options: {
                httpOnly: true,
                sameSite: "none",
                path: "/",
                secure: true,
                maxAge: 60 * 15,
              },
            },
            nonce: {
              name: "__Secure-authjs.nonce",
              options: {
                httpOnly: true,
                sameSite: "none",
                path: "/",
                secure: true,
              },
            },
          },
        }
      : {}),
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

export const { handlers, auth, signIn, signOut } = NextAuth(req => buildAuthConfig(req));

export { isDatabaseConfigured };
