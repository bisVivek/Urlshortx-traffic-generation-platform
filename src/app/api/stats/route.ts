import { NextResponse, type NextRequest } from "next/server";
import { dashboardStats } from "@/lib/stats";

export async function GET(req: NextRequest) {
  const days = Math.min(90, Math.max(1, parseInt(req.nextUrl.searchParams.get("days") || "14", 10) || 14));
  const linkRaw = parseInt(req.nextUrl.searchParams.get("link") || "", 10);
  const stats = dashboardStats(days, Number.isFinite(linkRaw) ? linkRaw : null);
  return NextResponse.json(stats, { headers: { "Cache-Control": "no-store" } });
}
