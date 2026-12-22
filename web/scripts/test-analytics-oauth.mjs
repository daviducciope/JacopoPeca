// node --conditions=react-server --require tsx/cjs scripts/test-analytics-oauth.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server.js";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
const loadModule = createRequire(import.meta.url);
test("GA4 OAuth, simulated Google and database", async () => {
  process.env.GA4_PRIVATE_KEY = randomBytes(64).toString("hex");
  process.env.DATABASE_URL = "postgresql://localhost/mock";
  let row = null,
    denied = false,
    refreshes = 0;
  globalThis.__jacopoPrisma = {
    analyticsGrant: {
      findUnique: async () => row,
      create: async ({ data }) => {
        row = data;
      },
      deleteMany: async () => {
        row = null;
      },
    },
  };
  const { POST, GET } = loadModule(
    "../src/app/api/admin/analytics/oauth/route.ts",
  );
  const { callback, scope, site, digest } = loadModule(
    "../src/lib/analytics-oauth.ts",
  );
  const { statistics } = loadModule("../src/lib/admin-stats.ts");
  const secret = "test-client-secret";
  let expected;
  globalThis.fetch = async (url, options) => {
    if (url === "https://oauth2.googleapis.com/token") {
      const params = options.body;
      assert.equal(params.get("client_secret"), secret);
      if (params.get("grant_type") === "authorization_code") {
        assert.equal(digest(params.get("code_verifier")), expected);
        return Response.json({
          scope,
          access_token: "access",
          refresh_token: "offline-test",
        });
      }
      assert.equal(params.get("refresh_token"), "offline-test");
      refreshes++;
      return Response.json({ access_token: "access", expires_in: 3600 });
    }
    if (url === "https://oauth2.googleapis.com/revoke")
      return new Response(null, { status: 200 });
    assert.match(
      url,
      /^https:\/\/analyticsdata\.googleapis\.com\/v1beta\/properties\/562879876:run(Realtime)?Report$/,
    );
    assert.equal(options.headers.Authorization, "Bearer access");
    return Response.json({}, { status: denied ? 403 : 200 });
  };
  const post = (body, origin = site) =>
    POST(
      new NextRequest(callback, { method: "POST", headers: { origin }, body }),
    );
  const status = (res) =>
    new URL(res.headers.get("location")).searchParams.get("ga");
  const begin = async () => {
    const body = new FormData();
    body.set(
      "client",
      new File(
        [
          JSON.stringify({
            web: {
              client_secret: secret,
              client_id: "test.apps.googleusercontent.com",
              redirect_uris: [callback],
            },
          }),
        ],
        "client.json",
      ),
    );
    const res = await post(body);
    assert.equal(res.status, 303);
    const url = new URL(res.headers.get("location"));
    assert.equal(url.origin, "https://accounts.google.com");
    assert.equal(url.searchParams.get("scope"), scope);
    assert.equal(url.searchParams.get("redirect_uri"), callback);
    expected = url.searchParams.get("code_challenge");
    const cookie = res.headers.get("set-cookie").split(";")[0];
    assert.ok(!cookie.includes(secret) && !url.href.includes(secret));
    return (state = url.searchParams.get("state")) =>
      GET(
        new NextRequest(callback + "?code=test&state=" + state, {
          headers: { cookie },
        }),
      );
  };
  assert.equal((await post(new FormData(), "https://example.org")).status, 403);
  assert.equal(status(await post(new FormData())), "file");
  assert.equal(status(await (await begin())("wrong")), "expired");
  assert.equal(row, null);
  assert.equal(status(await (await begin())()), "connected");
  assert.ok(
    !row.ciphertext.includes(secret) &&
      !row.ciphertext.includes("offline-test"),
  );
  const saved = row.ciphertext;
  denied = true;
  assert.equal(status(await (await begin())()), "access");
  assert.equal(row.ciphertext, saved);
  denied = false;
  const stats = await statistics(7);
  assert.ok(stats.configured && stats.live && stats.traffic);
  assert.equal(refreshes, 1);
  assert.equal(
    status(await post(new URLSearchParams({ action: "disconnect" }))),
    "removed",
  );
  assert.equal(row, null);
  assert.equal((await statistics(7)).live, null);
});
