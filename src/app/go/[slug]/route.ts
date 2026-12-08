import { NextResponse, type NextRequest } from "next/server";
import { get, run } from "@/lib/db";
import { cleanSource, clientIp, isBot, visitorHash } from "@/lib/tracking";
import type { Link } from "@/lib/types";

/**
 * Tracked redirect: /go/<slug>?s=<source>&p=<postId>
 * Records one click (bots flagged, repeat visits within 24h marked non-unique)
 * and sends the visitor on to the real short link.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/go/[slug]">) {
  const { slug } = await ctx.params;
  const link = get<Link>("SELECT * FROM links WHERE slug = ?", slug);
  if (!link) return new NextResponse("Link not found", { status: 404 });

  try {
    const ua = (req.headers.get("user-agent") || "").slice(0, 400);
    const hash = visitorHash(clientIp(req.headers), ua);
    const bot = isBot(ua) || req.headers.get("purpose") === "prefetch" || req.headers.get("sec-purpose")?.includes("prefetch");
    const source = cleanSource(req.nextUrl.searchParams.get("s"));
    const postIdRaw = parseInt(req.nextUrl.searchParams.get("p") || "", 10);
    const postId = Number.isFinite(postIdRaw) ? postIdRaw : null;
    const seen = get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM clicks WHERE link_id = ? AND visitor_hash = ? AND is_bot = 0 AND ts >= datetime('now', '-1 day')",
      link.id,
      hash,
    )!.n;
    run(
      `INSERT INTO clicks (link_id, source, post_id, visitor_hash, user_agent, referrer, is_bot, is_unique)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      link.id,
      source,
      postId,
      hash,
      ua,
      (req.headers.get("referer") || "").slice(0, 300),
      bot ? 1 : 0,
      !bot && seen === 0 ? 1 : 0,
    );
  } catch (err) {
    // Never block the visitor because of a tracking error.
    console.error("click tracking failed", err);
  }

  return NextResponse.redirect(link.target_url, {
    status: 302,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
