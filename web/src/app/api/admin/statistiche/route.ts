import { statistics } from "@/lib/admin-stats";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const days = Number(query.get("days") ?? 7);
  if (![1, 7, 30, 90].includes(days))
    return new Response(null, { status: 400 });
  return Response.json(await statistics(days), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
