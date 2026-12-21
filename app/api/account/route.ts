import { eq } from "drizzle-orm";
import { auth, getConfiguredOAuthProviders, isCredentialsAuthEnabled, isDatabaseConfigured } from "@/auth";
import { getDb } from "@/lib/db";
import { accounts, users } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function safeAuth() {
  try {
    return await auth();
  } catch (error) {
    console.warn("[account] auth() unavailable:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** GET /api/account — returns current session, profile, auth providers, and cloud sync status. */
export async function GET() {
  const configuredProviders = getConfiguredOAuthProviders();
  const credentialsEnabled = isCredentialsAuthEnabled();
  const cloudSyncEnabled = isDatabaseConfigured();
  const session = await safeAuth();

  if (!session?.user?.id) {
    return Response.json(
      {
        authenticated: false,
        user: null,
        profile: null,
        linkedProviders: [],
        hasPassword: false,
        configuredProviders,
        credentialsEnabled,
        cloudSyncEnabled,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const db = getDb();
  let profile: { bio: string | null; preferredModel: string | null; createdAt: string | null } | null = null;
  let linkedProviders: string[] = [];
  let hasPassword = false;
  let userName = session.user.name ?? null;
  let userEmail = session.user.email ?? null;
  let userImage = session.user.image ?? null;

  if (db) {
    try {
      const [row] = await db.select().from(users).where(eq(users.id, session.user.id)).limit(1);
      if (row) {
        userName = row.name ?? userName;
        userEmail = row.email ?? userEmail;
        userImage = row.image ?? userImage;
        hasPassword = Boolean(row.passwordHash);
        profile = {
          bio: row.bio ?? null,
          preferredModel: row.preferredModel ?? null,
          createdAt: row.createdAt ? row.createdAt.toISOString() : null,
        };
      }
      const linked = await db.select({ provider: accounts.provider }).from(accounts).where(eq(accounts.userId, session.user.id));
      linkedProviders = Array.from(new Set(linked.map(a => a.provider)));
    } catch (error) {
      console.error("[account] failed to query user profile:", error);
    }
  }

  return Response.json(
    {
      authenticated: true,
      user: {
        id: session.user.id,
        name: userName,
        email: userEmail,
        image: userImage,
      },
      profile,
      linkedProviders,
      hasPassword,
      configuredProviders,
      credentialsEnabled,
      cloudSyncEnabled,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** PATCH /api/account — update the signed-in user's profile fields. */
export async function PATCH(request: Request) {
  const session = await safeAuth();
  if (!session?.user?.id) {
    return Response.json({ message: "Sign in required." }, { status: 401 });
  }
  const db = getDb();
  if (!db) {
    return Response.json({ message: "Database is not configured on this server." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return Response.json({ message: "Invalid JSON body." }, { status: 400 });
  }

  const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (typeof body.name === "string") {
    const trimmed = body.name.trim().slice(0, 80);
    if (!trimmed) return Response.json({ message: "Display name cannot be empty." }, { status: 400 });
    patch.name = trimmed;
  }
  if (typeof body.bio === "string") {
    patch.bio = body.bio.trim().slice(0, 300) || null;
  }
  if (typeof body.preferredModel === "string") {
    patch.preferredModel = body.preferredModel.trim().slice(0, 140) || null;
  }

  await db.update(users).set(patch).where(eq(users.id, session.user.id));
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

/** DELETE /api/account — permanently delete the signed-in user's account and all cloud-synced data. */
export async function DELETE() {
  const session = await safeAuth();
  if (!session?.user?.id) {
    return Response.json({ message: "Sign in required." }, { status: 401 });
  }
  const db = getDb();
  if (!db) {
    return Response.json({ message: "Database is not configured on this server." }, { status: 503 });
  }

  await db.delete(users).where(eq(users.id, session.user.id));
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
