import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  callback,
  scope,
  site,
  property,
  seal,
  open,
  digest,
  token,
  disconnect,
  clearToken,
  readGrant,
  type Client,
} from "@/lib/analytics-oauth";
import { requirePrisma } from "@/lib/prisma";

const cookie = "__Host-jp-ga-flow";
const flags = {
  secure: true,
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
};
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};
const credentials = z.object({
  web: z.object({
    client_id: z
      .string()
      .max(256)
      .regex(/^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/),
    client_secret: z.string().min(8).max(512),
    redirect_uris: z
      .array(z.string())
      .refine((values) => values.includes(callback)),
  }),
});
type Flow = {
  client: Client;
  state: string;
  verifier: string;
  expires: number;
  previous: string;
};
function done(status: string) {
  const response = NextResponse.redirect(
    site + "/admin/statistiche/?ga=" + status,
    { status: 303, headers },
  );
  response.cookies.set(cookie, "", { ...flags, maxAge: 0 });
  return response;
}
// Both handlers are behind the existing /api/admin middleware.
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== site)
    return new Response(null, { status: 403, headers });
  if (Number(request.headers.get("content-length") || 0) > 32768)
    return done("file");
  try {
    const form = await request.formData();
    if (form.get("action") === "disconnect")
      return done((await disconnect()) ? "removed" : "local");
    const file = form.get("client");
    if (!(file instanceof File) || file.size > 16384) return done("file");
    const data = credentials.safeParse(
      JSON.parse(await file.text().catch(() => "null")),
    );
    if (!data.success) return done("file");
    const { client_id, client_secret } = data.data.web;
    const previous = await readGrant();
    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(48).toString("base64url");
    const flow: Flow = {
      client: { client_id, client_secret },
      state,
      verifier,
      expires: Date.now() + 600000,
      previous: digest(previous?.ciphertext ?? ""),
    };
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id,
      scope,
      redirect_uri: callback,
      response_type: "code",
      access_type: "offline",
      prompt: "consent select_account",
      state,
      code_challenge: digest(verifier),
      code_challenge_method: "S256",
    }).toString();
    const response = NextResponse.redirect(url, { status: 303, headers });
    response.cookies.set(cookie, seal(flow, "flow"), { ...flags, maxAge: 600 });
    return response;
  } catch (error) {
    return done(error instanceof SyntaxError ? "file" : "setup");
  }
}
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  let flow: Flow;
  try {
    flow = open<Flow>(request.cookies.get(cookie)?.value ?? "", "flow");
  } catch {
    return done("expired");
  }
  if (flow.expires < Date.now() || flow.state !== query.get("state"))
    return done("expired");
  const code = query.get("code");
  if (!code || query.has("error")) return done("cancelled");
  try {
    const data = await token({
      ...flow.client,
      code,
      code_verifier: flow.verifier,
      redirect_uri: callback,
      grant_type: "authorization_code",
    });
    if (!data.refresh_token) return done("refresh");
    const check = await fetch(
      "https://analyticsdata.googleapis.com/v1beta/properties/" +
        property +
        ":runReport",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + data.access_token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          dateRanges: [{ startDate: "yesterday", endDate: "today" }],
          metrics: [{ name: "sessions" }],
        }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(9000),
      },
    );
    if (!check.ok) return done(check.status === 403 ? "access" : "api");
    const ciphertext = seal(
      { ...flow.client, refresh_token: data.refresh_token },
      "grant",
    );
    const db = requirePrisma();
    const old = await readGrant();
    if (digest(old?.ciphertext ?? "") !== flow.previous) return done("expired");
    if (old) {
      const result = await db.analyticsGrant.updateMany({
        where: { id: property, ciphertext: old.ciphertext },
        data: { ciphertext },
      });
      if (result.count !== 1) return done("expired");
    } else
      await db.analyticsGrant.create({ data: { id: property, ciphertext } });
    clearToken();
    return done("connected");
  } catch {
    return done("exchange");
  }
}
