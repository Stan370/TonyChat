import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { conversations, customAgents } from "@/lib/db/schema";
import { sanitizeAgent } from "@/lib/syncMerge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PUT /api/sync/agents/:id — upsert a custom agent owned by the signed-in user. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return Response.json({ message: "Sign in required." }, { status: 401 });
  const db = getDb();
  if (!db) return Response.json({ cloudSyncEnabled: false }, { status: 503 });

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const agent = sanitizeAgent({ ...(body ?? {}), id });
  if (!agent) return Response.json({ message: "Invalid agent payload." }, { status: 400 });

  const userId = session.user.id;
  await db
    .insert(customAgents)
    .values({
      userId,
      id: agent.id,
      name: agent.name,
      description: agent.description,
      avatar: agent.avatar,
      avatarBg: agent.avatarBg ?? null,
      category: agent.category,
      tags: agent.tags,
      author: agent.author,
      systemPrompt: agent.systemPrompt,
      model: agent.model ?? null,
      starters: agent.starters ?? null,
      createdAt: agent.createdAt ?? new Date().toISOString(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [customAgents.userId, customAgents.id],
      set: {
        name: agent.name,
        description: agent.description,
        avatar: agent.avatar,
        avatarBg: agent.avatarBg ?? null,
        category: agent.category,
        tags: agent.tags,
        author: agent.author,
        systemPrompt: agent.systemPrompt,
        model: agent.model ?? null,
        starters: agent.starters ?? null,
        updatedAt: new Date(),
      },
    });

  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

/** DELETE /api/sync/agents/:id — delete a custom agent and its conversations for the signed-in user. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return Response.json({ message: "Sign in required." }, { status: 401 });
  const db = getDb();
  if (!db) return Response.json({ cloudSyncEnabled: false }, { status: 503 });

  const { id } = await params;
  const userId = session.user.id;
  await db.transaction(async tx => {
    await tx.delete(customAgents).where(and(eq(customAgents.userId, userId), eq(customAgents.id, id)));
    await tx.delete(conversations).where(and(eq(conversations.userId, userId), eq(conversations.agentId, id)));
  });
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
