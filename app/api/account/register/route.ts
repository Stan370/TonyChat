import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { hashPassword, validateDisplayName, validateEmail, validatePassword } from "@/lib/server/password";
import { checkRateLimit, clientIp } from "@/lib/server/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/account/register — create a native TonyChat email + password account. */
export async function POST(request: Request) {
  const rl = checkRateLimit(`register:${clientIp(request)}`, 10, 15 * 60_000);
  if (!rl.allowed) {
    return Response.json(
      { message: `Too many sign-up attempts. Please try again in ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds), "Cache-Control": "no-store" } },
    );
  }

  const db = getDb();
  if (!db) {
    return Response.json(
      { message: "Account registration requires PostgreSQL (DATABASE_URL) to be configured on this server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return Response.json({ message: "Invalid JSON body." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const emailCheck = validateEmail((body as Record<string, unknown>).email);
  if (!emailCheck.ok) {
    return Response.json({ message: emailCheck.message }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const passwordCheck = validatePassword((body as Record<string, unknown>).password);
  if (!passwordCheck.ok) {
    return Response.json({ message: passwordCheck.message }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const nameCheck = validateDisplayName((body as Record<string, unknown>).name, emailCheck.email);
  if (!nameCheck.ok) {
    return Response.json({ message: nameCheck.message }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const [existing] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, emailCheck.email))
    .limit(1);

  if (existing) {
    return Response.json(
      {
        message: existing.passwordHash
          ? "An account with this email already exists. Try signing in instead."
          : "This email is already linked to a Google or GitHub sign-in. Sign in with that provider, then optionally set a password in Account settings.",
      },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    );
  }

  const passwordHash = await hashPassword(passwordCheck.password);

  try {
    const [created] = await db
      .insert(users)
      .values({
        name: nameCheck.name,
        email: emailCheck.email,
        passwordHash,
      })
      .returning({ id: users.id, name: users.name, email: users.email });

    return Response.json({ ok: true, user: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") {
      return Response.json(
        { message: "An account with this email already exists. Try signing in instead." },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[register] failed to create user:", error);
    return Response.json({ message: "Could not create account right now. Please try again." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
