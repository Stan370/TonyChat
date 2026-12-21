import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { chatMessages, conversations } from "@/lib/db/schema";
import { sanitizeConversation, sanitizeMessage } from "@/lib/syncMerge";
import type { ChatMessage } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PUT /api/sync/conversations/:id — upsert one conversation and its ordered messages. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return Response.json({ message: "Sign in required." }, { status: 401 });
  const db = getDb();
  if (!db) return Response.json({ cloudSyncEnabled: false }, { status: 503 });

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const conv = sanitizeConversation({ ...(body?.conversation ?? {}), id });
  if (!conv) return Response.json({ message: "Invalid conversation payload." }, { status: 400 });

  const rawMsgs: unknown[] | null = Array.isArray(body?.messages) ? (body.messages as unknown[]) : null;
  const msgs: ChatMessage[] | null = rawMsgs
    ? rawMsgs
        .map(item => sanitizeMessage(item))
        .filter((m): m is ChatMessage => m !== null)
        .slice(-300)
    : null;
  const userId = session.user.id;

  await db.transaction(async tx => {
    await tx
      .insert(conversations)
      .values({
        userId,
        id: conv.id,
        agentId: conv.agentId,
        title: conv.title,
        model: conv.model ?? null,
        createdAt: conv.createdAt,
        updatedAt: conv.updatedAt,
      })
      .onConflictDoUpdate({
        target: [conversations.userId, conversations.id],
        set: {
          title: conv.title,
          model: conv.model ?? null,
          updatedAt: conv.updatedAt,
        },
      });

    if (msgs !== null) {
      await tx.delete(chatMessages).where(and(eq(chatMessages.userId, userId), eq(chatMessages.conversationId, conv.id)));
      if (msgs.length > 0) {
        await tx.insert(chatMessages).values(
          msgs.map((m, position) => ({
            id: `${userId}:${conv.id}:${position}`,
            userId,
            conversationId: conv.id,
            position,
            role: m.role,
            content: m.content,
            attachments: m.attachments ?? null,
            model: m.model ?? null,
            direct: m.direct ?? null,
            error: m.error ?? null,
            createdAt: m.createdAt ?? null,
          })),
        );
      }
    }
  });

  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

/** DELETE /api/sync/conversations/:id — delete a conversation owned by the signed-in user. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return Response.json({ message: "Sign in required." }, { status: 401 });
  const db = getDb();
  if (!db) return Response.json({ cloudSyncEnabled: false }, { status: 503 });

  const { id } = await params;
  await db.delete(conversations).where(and(eq(conversations.userId, session.user.id), eq(conversations.id, id)));
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
