import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { hashPassword, validatePassword, verifyPassword } from "@/lib/server/password";
import { checkRateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/account/password — set a password (for OAuth accounts) or change an existing password. */
export async function POST(request: Request) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return Response.json({ message: "Sign in required." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const rl = checkRateLimit(`password:${session.user.id}`, 10, 15 * 60_000);
  if (!rl.allowed) {
    return Response.json(
      { message: `Too many password attempts. Please try again in ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds), "Cache-Control": "no-store" } },
    );
  }

  const db = getDb();
  if (!db) {
    return Response.json({ message: "Database is not configured on this server." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return Response.json({ message: "Invalid JSON body." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const newCheck = validatePassword((body as Record<string, unknown>).newPassword);
  if (!newCheck.ok) {
    return Response.json({ message: newCheck.message }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const [row] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!row) {
    return Response.json({ message: "Account not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  if (row.passwordHash) {
    const currentPassword = typeof (body as Record<string, unknown>).currentPassword === "string" ? String((body as Record<string, unknown>).currentPassword) : "";
    if (!currentPassword) {
      return Response.json({ message: "Please enter your current password." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    const ok = await verifyPassword(currentPassword, row.passwordHash);
    if (!ok) {
      return Response.json({ message: "Current password is incorrect." }, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
  }

  const nextHash = await hashPassword(newCheck.password);
  await db.update(users).set({ passwordHash: nextHash, updatedAt: new Date() }).where(eq(users.id, session.user.id));

  return Response.json(
    { ok: true, mode: row.passwordHash ? "updated" : "set" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
