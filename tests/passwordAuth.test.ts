import { describe, expect, it } from "vitest";
import { hashPassword, normalizeEmail, validateDisplayName, validateEmail, validatePassword, verifyPassword } from "@/lib/server/password";

describe("password hashing & account input validation", () => {
  it("hashes passwords with unique salts and verifies matching passwords", async () => {
    const hash1 = await hashPassword("correct-horse-battery");
    const hash2 = await hashPassword("correct-horse-battery");

    expect(hash1.startsWith("scrypt$")).toBe(true);
    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword("correct-horse-battery", hash1)).toBe(true);
    expect(await verifyPassword("correct-horse-battery", hash2)).toBe(true);
    expect(await verifyPassword("wrong-password", hash1)).toBe(false);
  });

  it("rejects malformed or missing hashes cleanly without throwing", async () => {
    expect(await verifyPassword("anything123", null)).toBe(false);
    expect(await verifyPassword("anything123", "")).toBe(false);
    expect(await verifyPassword("anything123", "plain$abc$def")).toBe(false);
    expect(await verifyPassword("anything123", "scrypt$abc$not-hex")).toBe(false);
  });

  it("validates and normalizes email, password, and display names", () => {
    expect(normalizeEmail("  Alice@Example.COM ")).toBe("alice@example.com");
    expect(validateEmail("  Alice@Example.COM ")).toEqual({ ok: true, email: "alice@example.com" });
    expect(validateEmail("not-an-email").ok).toBe(false);

    expect(validatePassword("short").ok).toBe(false);
    expect(validatePassword("validPass123")).toEqual({ ok: true, password: "validPass123" });
    expect(validatePassword("a".repeat(200)).ok).toBe(false);

    expect(validateDisplayName("  Tony  ")).toEqual({ ok: true, name: "Tony" });
    expect(validateDisplayName("", "stan@example.com")).toEqual({ ok: true, name: "stan" });
    expect(validateDisplayName("")).toEqual({ ok: false, message: "Please enter a display name." });
  });
});
