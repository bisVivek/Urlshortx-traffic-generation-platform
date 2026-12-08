import "server-only";
import { get } from "./db";
import type { Page } from "./types";

export type PageStats = { views: number; unique: number; bots: number; clicks: number };

/**
 * Views are real (non-bot) page views; unique counts distinct visitors.
 * CTA clicks are non-bot clicks on the page's link that came from a landing page
 * (source = 'page') since the page was created.
 */
export function pageStats(page: Pick<Page, "id" | "link_id" | "created_at">): PageStats {
  const v = get<{ views: number; uniq: number; bots: number }>(
    `SELECT
       COALESCE(SUM(CASE WHEN is_bot = 0 THEN 1 ELSE 0 END), 0) AS views,
       COUNT(DISTINCT CASE WHEN is_bot = 0 THEN visitor_hash END) AS uniq,
       COALESCE(SUM(is_bot), 0) AS bots
     FROM page_views WHERE page_id = ?`,
    page.id,
  );
  const clicks = page.link_id
    ? (get<{ n: number }>(
        `SELECT COUNT(*) AS n FROM clicks WHERE link_id = ? AND source = 'page' AND is_bot = 0 AND ts >= ?`,
        page.link_id,
        page.created_at,
      )?.n ?? 0)
    : 0;
  return { views: v?.views ?? 0, unique: v?.uniq ?? 0, bots: v?.bots ?? 0, clicks };
}
