import { and, asc, desc, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, type TonyChatDb } from "@/lib/db";
import { chatMessages, conversations, customAgents, userFavorites } from "@/lib/db/schema";
import { mergeSnapshots, sanitizeSyncSnapshot, type SyncSnapshot } from "@/lib/syncMerge";
import type { Agent, ChatMessage, Conversation } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function loadCloudSnapshot(db: TonyChatDb, userId: string): Promise<SyncSnapshot> {
  const [agentRows, favRows, convRows, msgRows] = await Promise.all([
    db.select().from(customAgents).where(eq(customAgents.userId, userId)),
    db.select().from(userFavorites).where(eq(userFavorites.userId, userId)),
    db.select().from(conversations).where(eq(conversations.userId, userId)).orderBy(desc(conversations.updatedAt)),
    db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.userId, userId))
      .orderBy(asc(chatMessages.conversationId), asc(chatMessages.position)),
  ]);

  const mappedAgents: Agent[] = agentRows.map(r => ({
    id: r.id,
    name: r.name,
    description: r.description,
    avatar: r.avatar,
    avatarBg: r.avatarBg ?? undefined,
    category: r.category,
    tags: r.tags ?? [],
    author: r.author,
    systemPrompt: r.systemPrompt,
    model: r.model ?? undefined,
    starters: r.starters ?? undefined,
    custom: true,
    featured: false,
    createdAt: r.createdAt,
  }));

  const mappedConvs: Conversation[] = convRows.map(r => ({
    id: r.id,
    agentId: r.agentId,
    title: r.title,
    model: r.model ?? undefined,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));

  const messages: Record<string, ChatMessage[]> = {};
  for (const r of msgRows) {
    (messages[r.conversationId] ??= []).push({
      role: r.role as ChatMessage["role"],
      content: r.content,
      attachments: r.attachments ?? undefined,
      model: r.model ?? undefined,
      direct: r.direct ?? undefined,
      error: r.error ?? undefined,
      createdAt: r.createdAt ?? undefined,
    });
  }

  return {
    customAgents: mappedAgents,
    favorites: favRows.map(r => r.agentId),
    conversations: mappedConvs,
    messages,
  };
}

/** GET /api/sync — fetch the signed-in user's full cloud snapshot (API keys are never stored). */
export async function GET() {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return Response.json({ message: "Sign in required." }, { status: 401 });
  }
  const db = getDb();
  if (!db) {
    return Response.json({ cloudSyncEnabled: false }, { status: 503 });
  }
  const snapshot = await loadCloudSnapshot(db, session.user.id);
  return Response.json(snapshot, { headers: { "Cache-Control": "no-store" } });
}

/** POST /api/sync — merge local browser state with cloud DB and return the unified snapshot. */
export async function POST(request: Request) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return Response.json({ message: "Sign in required." }, { status: 401 });
  }
  const db = getDb();
  if (!db) {
    return Response.json({ cloudSyncEnabled: false }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const local = sanitizeSyncSnapshot(body);
  const userId = session.user.id;
  const cloud = await loadCloudSnapshot(db, userId);
  const merged = mergeSnapshots(local, cloud);

  const cloudConvById = new Map(cloud.conversations.map(c => [c.id, c]));
  const cloudAgentIds = new Set(cloud.customAgents.map(a => a.id));
  const cloudFavs = new Set(cloud.favorites);

  await db.transaction(async tx => {
    // Insert any new custom agents from local browser
    for (const agent of merged.customAgents) {
      if (cloudAgentIds.has(agent.id)) continue;
      await tx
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
        .onConflictDoNothing();
    }

    // Union favorites
    for (const agentId of merged.favorites) {
      if (cloudFavs.has(agentId)) continue;
      await tx.insert(userFavorites).values({ userId, agentId }).onConflictDoNothing();
    }

    // Upsert new or newer conversations and their messages
    for (const conv of merged.conversations) {
      const prev = cloudConvById.get(conv.id);
      const msgs = merged.messages[conv.id] ?? [];
      const prevMsgCount = cloud.messages[conv.id]?.length ?? 0;
      const shouldWrite = !prev || conv.updatedAt.localeCompare(prev.updatedAt) > 0 || msgs.length > prevMsgCount;
      if (!shouldWrite) continue;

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

  return Response.json(merged, { headers: { "Cache-Control": "no-store" } });
}
