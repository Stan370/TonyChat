// Drizzle ORM PostgreSQL schema for TonyChat accounts & cloud sync.
// IMPORTANT: API keys are NEVER stored in the database — they stay strictly in the user's browser.
import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";
import type { Attachment } from "@/lib/types";

// ---- Auth.js v5 standard tables -------------------------------------------------

export const users = pgTable("user", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),
  // Optional scrypt password hash for native TonyChat email/password accounts (never returned to clients).
  passwordHash: text("password_hash"),
  // Extended TonyChat profile fields
  bio: text("bio"),
  preferredModel: text("preferred_model"),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
});

export const accounts = pgTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  account => [primaryKey({ columns: [account.provider, account.providerAccountId] })],
);

export const sessions = pgTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  vt => [primaryKey({ columns: [vt.identifier, vt.token] })],
);

// ---- TonyChat user data tables (API keys intentionally excluded) ----------------

export const customAgents = pgTable(
  "custom_agent",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    avatar: text("avatar").notNull().default("🤖"),
    avatarBg: text("avatar_bg"),
    category: text("category").notNull().default("General"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    author: text("author").notNull().default("You"),
    systemPrompt: text("system_prompt").notNull(),
    model: text("model"),
    starters: jsonb("starters").$type<string[]>(),
    createdAt: text("created_at").notNull(),
    updatedAt: timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
  },
  t => [primaryKey({ columns: [t.userId, t.id] })],
);

export const userFavorites = pgTable(
  "user_favorite",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    agentId: text("agent_id").notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  t => [primaryKey({ columns: [t.userId, t.agentId] })],
);

export const conversations = pgTable(
  "conversation",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    agentId: text("agent_id").notNull(),
    title: text("title").notNull(),
    model: text("model"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  t => [
    primaryKey({ columns: [t.userId, t.id] }),
    index("conversation_user_updated_idx").on(t.userId, t.updatedAt),
  ],
);

export const chatMessages = pgTable(
  "chat_message",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    conversationId: text("conversation_id").notNull(),
    position: integer("position").notNull(),
    role: text("role").notNull(),
    content: text("content").notNull(),
    attachments: jsonb("attachments").$type<Attachment[]>(),
    model: text("model"),
    direct: boolean("direct"),
    error: boolean("error"),
    createdAt: text("created_at"),
  },
  t => [
    foreignKey({
      columns: [t.userId, t.conversationId],
      foreignColumns: [conversations.userId, conversations.id],
      name: "chat_message_conversation_fk",
    }).onDelete("cascade"),
    index("chat_message_conv_pos_idx").on(t.userId, t.conversationId, t.position),
  ],
);
