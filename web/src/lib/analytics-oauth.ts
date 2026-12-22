import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  createHash,
} from "node:crypto";
import { requirePrisma } from "./prisma";

export const property = "562879876";
export const site = "https://jacopopeca.com";
export const callback = site + "/api/admin/analytics/oauth/";
export const scope = "https://www.googleapis.com/auth/analytics.readonly";
export type Client = { client_id: string; client_secret: string };
type Grant = Client & { refresh_token: string };
function storageKey(purpose: string) {
  // Dedicated HKDF domain. The existing Lightsail key is never sent to Google.
  const root = process.env.GA4_PRIVATE_KEY;
  if (!root || root.length < 64) throw Error("Missing storage secret");
  return Buffer.from(
    hkdfSync(
      "sha256",
      root.replace(/\\n/g, "\n"),
      property,
      "jp:ga4:v1:" + purpose,
      32,
    ),
  );
}
export function seal(value: object, purpose: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", storageKey(purpose), iv);
  const body = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}
export function open<T>(text: string, purpose: string): T {
  const bytes = Buffer.from(text, "base64url");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    storageKey(purpose),
    bytes.subarray(0, 12),
  );
  cipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString(
      "utf8",
    ),
  );
}
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("base64url");
export async function readGrant() {
  return requirePrisma().analyticsGrant.findUnique({ where: { id: property } });
}
export async function token(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams(params),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw Error("OAuth error");
  const data = await res.json();
  if (
    typeof data.access_token !== "string" ||
    !data.access_token ||
    (data.scope && data.scope !== scope)
  )
    throw Error("Invalid grant");
  return data as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };
}
let current: { id: string; until: number; value: Promise<string> } | undefined;
export function clearToken() {
  current = undefined;
}
export function accessToken(ciphertext: string) {
  const id = digest(ciphertext);
  if (current?.id === id && current.until > Date.now()) return current.value;
  const grant = open<Grant>(ciphertext, "grant");
  const value = token({ ...grant, grant_type: "refresh_token" })
    .then((data) => {
      if (current?.id === id)
        current.until =
          Date.now() + Math.max(0, (data.expires_in || 300) - 90) * 1000;
      return data.access_token;
    })
    .catch((e) => {
      if (current?.id === id) clearToken();
      throw e;
    });
  current = { id, until: Date.now() + 15000, value };
  return value;
}
export async function disconnect() {
  const grant = await readGrant();
  if (!grant) return true;
  let revoked = false;
  try {
    const { refresh_token } = open<Grant>(grant.ciphertext, "grant");
    const res = await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      body: new URLSearchParams({ token: refresh_token }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    revoked = res.ok;
  } catch {
    /* Always allow removal of a stale or unreadable local grant. */
  }
  await requirePrisma().analyticsGrant.deleteMany({
    where: { id: property, ciphertext: grant.ciphertext },
  });
  clearToken();
  return revoked;
}
