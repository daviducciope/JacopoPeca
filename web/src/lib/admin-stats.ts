import "server-only";
import { accessToken, digest, property, readGrant } from "./analytics-oauth";
import { requirePrisma } from "./prisma";

type Row = {
  dimensionValues?: { value: string }[];
  metricValues: { value: string }[];
};
const cache = new Map<string, { until: number; value: Promise<unknown> }>();
function memo<T>(
  id: string,
  seconds: number,
  read: () => Promise<T>,
): Promise<T> {
  for (const [key, item] of cache)
    if (item.until <= Date.now()) cache.delete(key);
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
async function report(
  ciphertext: string,
  live: boolean,
  dimension: string,
  metrics: string[],
  options: object = {},
) {
  // Admin and preview traffic is suppressed at collection. Only historical
  // reports support the path filter for previously collected admin visits.
  const storefront = {
    notExpression: {
      filter: {
        fieldName: "pagePath",
        stringFilter: {
          matchType: "FULL_REGEXP",
          value: "/admin(/.*)?",
          caseSensitive: false,
        },
      },
    },
  };
  const existing = "dimensionFilter" in options && options.dimensionFilter;
  const token = await accessToken(ciphertext);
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
      dimensionFilter: live ? undefined : existing
        ? { andGroup: { expressions: [storefront, existing] } }
        : storefront,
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
async function liveStats(ciphertext: string) {
  const [short, long, minutes, pages, cities, countries, devices] =
    await Promise.all([
      report(ciphertext, true, "", ["activeUsers"], {
        minuteRanges: [{ startMinutesAgo: 4, endMinutesAgo: 0 }],
      }),
      report(ciphertext, true, "", ["activeUsers", "screenPageViews"]),
      ...[
        "minutesAgo",
        "unifiedScreenName",
        "city",
        "country",
        "deviceCategory",
      ].map((d) =>
        report(ciphertext, true, d, [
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
    pages: pages.filter(({ label }) => !/^Dashboard Admin\b/i.test(label)),
    cities,
    countries,
    devices,
    at: Date.now(),
  };
}
async function history(ciphertext: string, days: number) {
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
    report(ciphertext, false, "", totals, range(0)),
    report(ciphertext, false, "", totals, range(days)),
    report(ciphertext, false, "sessionSource", ["sessions"], range(0)),
    report(
      ciphertext,
      false,
      "itemName",
      ["itemsViewed", "itemsPurchased"],
      range(0),
    ),
    report(ciphertext, false, "eventName", ["sessions"], {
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
  const grant = await readGrant().catch(() => undefined);
  const configured = !!grant;
  const id = grant ? digest(grant.ciphertext) : "";
  const [live, traffic, orders] = await Promise.all([
    grant
      ? memo("live" + id, 25, () => liveStats(grant.ciphertext)).catch(
          () => null,
        )
      : null,
    grant
      ? memo("history" + days + id, 300, () =>
          history(grant.ciphertext, days),
        ).catch(() => null)
      : null,
    memo("sales" + days, 25, () => sales(days)).catch(() => null),
  ]);
  return {
    configured,
    storageReady:
      grant !== undefined && (process.env.GA4_PRIVATE_KEY?.length ?? 0) >= 64,
    live,
    traffic,
    orders,
  };
}
export type Stats = Awaited<ReturnType<typeof statistics>>;
