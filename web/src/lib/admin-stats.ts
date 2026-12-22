import "server-only";
import { sign } from "node:crypto";
import { requirePrisma } from "./prisma";

type Row = {
  dimensionValues?: { value: string }[];
  metricValues: { value: string }[];
};
const property = process.env.GA4_PROPERTY_ID;
const email = process.env.GA4_CLIENT_EMAIL;
const key = process.env.GA4_PRIVATE_KEY?.replace(/\\n/g, "\n");
const cache = new Map<string, { until: number; value: Promise<unknown> }>();
function memo<T>(
  id: string,
  seconds: number,
  read: () => Promise<T>,
): Promise<T> {
  const old = cache.get(id);
  if (old && old.until > Date.now()) return old.value as Promise<T>;
  const value = read().catch((error) => {
    if (cache.get(id)?.value === value) cache.delete(id);
    throw error;
  });
  cache.set(id, { until: Date.now() + seconds * 1000, value });
  return value;
}
async function post(
  url: string,
  body: string | URLSearchParams,
  token?: string,
) {
  const res = await fetch(url, {
    method: "POST",
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    headers: token
      ? { Authorization: "Bearer " + token, "Content-Type": "application/json" }
      : {},
  });
  if (!res.ok) throw Error("HTTP " + res.status);
  return res.json();
}
async function authorize(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const aud = "https://oauth2.googleapis.com/token";
  const encode = (v: object) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const claims =
    encode({ alg: "RS256", typ: "JWT" }) +
    "." +
    encode({
      iss: email,
      scope: "https://www.googleapis.com/auth/analytics.readonly",
      aud,
      iat: now,
      exp: now + 3600,
    });
  const assertion =
    claims +
    "." +
    sign("RSA-SHA256", Buffer.from(claims), key!).toString("base64url");
  const data = await post(
    aud,
    new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  );
  if (!data.access_token) throw Error("OAuth");
  return data.access_token;
}
async function report(
  live: boolean,
  dimension: string,
  metrics: string[],
  options: object = {},
) {
  const token = await memo("token", 3300, authorize);
  const data = await post(
    "https://analyticsdata.googleapis.com/v1beta/properties/" +
      property +
      ":" +
      (live ? "runRealtimeReport" : "runReport"),
    JSON.stringify({
      dimensions: dimension ? [{ name: dimension }] : [],
      metrics: metrics.map((name) => ({ name })),
      ...(dimension
        ? {
            orderBys: [{ metric: { metricName: metrics[0] }, desc: true }],
            limit: dimension === "minutesAgo" ? "30" : "8",
          }
        : {}),
      ...options,
    }),
    token,
  );
  return ((data.rows ?? []) as Row[]).map((row) => ({
    label: row.dimensionValues?.[0]?.value ?? "",
    values: row.metricValues.map((m) => Number(m.value)),
  }));
}
const first = (rows: Awaited<ReturnType<typeof report>>) =>
  rows[0]?.values ?? [];
async function liveStats() {
  const [short, long, minutes, pages, cities, countries, devices] =
    await Promise.all([
      report(true, "", ["activeUsers"], {
        minuteRanges: [{ startMinutesAgo: 4, endMinutesAgo: 0 }],
      }),
      report(true, "", ["activeUsers", "screenPageViews"]),
      ...[
        "minutesAgo",
        "unifiedScreenName",
        "city",
        "country",
        "deviceCategory",
      ].map((d) =>
        report(true, d, [
          d === "minutesAgo" || d === "unifiedScreenName"
            ? "screenPageViews"
            : "activeUsers",
        ]),
      ),
    ]);
  return {
    short: first(short)[0] ?? 0,
    long: first(long)[0] ?? 0,
    views: first(long)[1] ?? 0,
    minutes,
    pages,
    cities,
    countries,
    devices,
    at: Date.now(),
  };
}
async function history(days: number) {
  const range = (offset: number) => ({
    dateRanges: [
      {
        startDate: days + offset - 1 + "daysAgo",
        endDate: offset ? offset + "daysAgo" : "today",
      },
    ],
  });
  const totals = [
    "totalUsers",
    "sessions",
    "screenPageViews",
    "averageSessionDuration",
  ];
  const [now, before, sources, products, events] = await Promise.all([
    report(false, "", totals, range(0)),
    report(false, "", totals, range(days)),
    report(false, "sessionSource", ["sessions"], range(0)),
    report(false, "itemName", ["itemsViewed", "itemsPurchased"], range(0)),
    report(false, "eventName", ["sessions"], {
      ...range(0),
      dimensionFilter: {
        filter: {
          fieldName: "eventName",
          inListFilter: {
            values: ["purchase", "add_to_cart", "begin_checkout"],
          },
        },
      },
    }),
  ]);
  return { now: first(now), before: first(before), sources, products, events };
}
// Convert Italian calendar boundaries independently, including DST changes.
function midnight(offset: number) {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Rome",
  }).format(new Date());
  const day = Date.parse(today + "T00:00:00Z") + offset * 86400000;
  const hour = Number(
    new Intl.DateTimeFormat("it-IT", {
      timeZone: "Europe/Rome",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(day - 10800000),
  );
  return new Date(day - (hour - 21) * 3600000);
}
async function sales(days: number) {
  const db = requirePrisma();
  const where = {
    createdAt: { gte: midnight(1 - days), lt: midnight(1) },
    status: { in: ["PAID", "FULFILLED"] as ("PAID" | "FULFILLED")[] },
    currency: { equals: "EUR", mode: "insensitive" as const },
  };
  const [orders, best] = await Promise.all([
    db.order.aggregate({ where, _sum: { totalCents: true }, _count: true }),
    db.orderItem.groupBy({
      by: ["productName"],
      where: { order: where },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: "desc" } },
      take: 8,
    }),
  ]);
  return {
    count: orders._count,
    cents: orders._sum.totalCents ?? 0,
    best: best.map((p) => ({
      label: p.productName,
      values: [p._sum.quantity ?? 0],
    })),
  };
}
export async function statistics(days: number) {
  const configured = Boolean(
    email && key && property && /^\d+$/.test(property),
  );
  const [live, traffic, orders] = await Promise.all([
    configured ? memo("live", 25, liveStats).catch(() => null) : null,
    configured
      ? memo("history" + days, 300, () => history(days)).catch(() => null)
      : null,
    memo("sales" + days, 25, () => sales(days)).catch(() => null),
  ]);
  return { configured, live, traffic, orders };
}
export type Stats = Awaited<ReturnType<typeof statistics>>;
