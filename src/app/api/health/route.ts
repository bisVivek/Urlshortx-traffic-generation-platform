import { NextResponse } from "next/server";
import { get } from "@/lib/db";

/** Public health check for Docker and the deploy workflow. Reveals nothing but up/down. */
export async function GET() {
  try {
    get("SELECT 1 AS ok");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
