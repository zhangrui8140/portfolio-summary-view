import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { one, text } from "./db.ts";

export function hashPassword(password: string, salt = randomBytes(16)): { saltHex: string; hashHex: string } {
  const hash = scryptSync(password, salt, 32);
  return { saltHex: salt.toString("hex"), hashHex: hash.toString("hex") };
}

export function verifyPassword(password: string, saltHex: string, hashHex: string): boolean {
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), 32);
  const expected = Buffer.from(hashHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function createSession(db: DatabaseSync, userId: number, nowIso: string): string {
  const token = randomBytes(24).toString("hex");
  const expires = new Date(new Date(nowIso).getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").run(token, userId, expires);
  return token;
}

export function userIdForToken(db: DatabaseSync, token: string | undefined, nowMs: number): number | null {
  if (!token) return null;
  const row = one(db, "SELECT user_id, expires_at FROM sessions WHERE token = ?", token);
  const expires = text(row, "expires_at");
  if (!row || !expires || new Date(expires).getTime() < nowMs) return null;
  const userId = row.user_id;
  return typeof userId === "number" ? userId : null;
}

export function sessionCookie(token: string): string {
  return `pm_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`;
}

export function clearCookie(): string {
  return "pm_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0";
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}
