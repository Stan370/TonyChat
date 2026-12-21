import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { userFavorites } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PUT /api/sync/favorites — replace the signed-in user's favorite agent IDs. */
export async function PUT(request: Request) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return Response.json({ message: "Sign in required." }, { status: 401 });
  const db = getDb();
  if (!db) return Response.json({ cloudSyncEnabled: false }, { status: 503 });

  const body = await request.json().catch(() => null);
  const rawList: unknown[] = Array.isArray(body?.favorites) ? (body.favorites as unknown[]) : [];
  const ids: string[] = Array.from(
    new Set(
      rawList
        .filter((f): f is string => typeof f === "string" && f.trim().length > 0)
        .map(f => f.slice(0, 80)),
    ),
  ).slice(0, 200);

  const userId = session.user.id;
  await db.transaction(async tx => {
    await tx.delete(userFavorites).where(eq(userFavorites.userId, userId));
    if (ids.length > 0) {
      await tx.insert(userFavorites).values(ids.map(agentId => ({ userId, agentId }))).onConflictDoNothing();
    }
  });

  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
