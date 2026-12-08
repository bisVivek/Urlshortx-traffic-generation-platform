import "server-only";
import { all, get } from "./db";

/** Everything the dashboard needs, computed from the clicks / shortener_stats / posts tables. */

export type DashboardStats = {
  days: number;
  linkId: number | null;
  totals: {
    clicks: number; // human clicks (bots excluded)
    unique: number; // unique human visitors (first click per visitor per link per 24h)
    bots: number;
    today: number;
    lastHour: number;
    shortenerViews: number;
    earnings: number;
    postsPublished: number;
    pageViews: number;
  };
  daily: Array<Record<string, number | string>>; // { date, <source>: n, ... }
  sources: string[]; // sources shown in `daily`, fixed order
  bySource: Array<{ source: string; clicks: number; unique: number }>;
  compare: Array<{ date: string; tracked: number; shortener: number }>;
  links: Array<{
    id: number;
    title: string;
    slug: string;
    clicks: number;
    unique: number;
    last24h: number;
    shortenerViews: number;
    earnings: number;
    posts: number;
  }>;
  recent: Array<{ ts: string; source: string; title: string; is_bot: number; is_unique: number }>;
  generatedAt: string;
};

/** Fixed display order: known sources keep their place (and color) whatever the counts. */
export const SOURCE_ORDER = ["telegram", "reddit", "page", "x", "discord", "whatsapp", "facebook", "pinterest"] as const;

function dateList(days: number): string[] {
  const out: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export function dashboardStats(days: number, linkId: number | null): DashboardStats {
  const since = `-${days - 1} days`;
  const linkFilter = linkId ? "AND c.link_id = ?" : "";
  const lp = (...p: (string | number)[]) => (linkId ? [...p, linkId] : p);

  const t = get<{ clicks: number; unique_: number; bots: number }>(
    `SELECT
       COALESCE(SUM(CASE WHEN is_bot = 0 THEN 1 ELSE 0 END), 0) AS clicks,
       COALESCE(SUM(CASE WHEN is_bot = 0 AND is_unique = 1 THEN 1 ELSE 0 END), 0) AS unique_,
       COALESCE(SUM(is_bot), 0) AS bots
     FROM clicks c WHERE ts >= date('now', ?) ${linkFilter}`,
    ...lp(since),
  )!;
  const today = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM clicks c WHERE is_bot = 0 AND ts >= date('now') ${linkFilter}`,
    ...lp(),
  )!.n;
  const lastHour = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM clicks c WHERE is_bot = 0 AND ts >= datetime('now', '-1 hour') ${linkFilter}`,
    ...lp(),
  )!.n;
  const sh = get<{ views: number; earnings: number }>(
    `SELECT COALESCE(SUM(views), 0) AS views, COALESCE(SUM(earnings), 0) AS earnings
     FROM shortener_stats WHERE date >= date('now', ?) ${linkId ? "AND link_id = ?" : ""}`,
    ...lp(since),
  )!;
  const postsPublished = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM posts WHERE status = 'published' AND published_at >= date('now', ?) ${linkId ? "AND link_id = ?" : ""}`,
    ...lp(since),
  )!.n;
  const pageViews = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM page_views v JOIN pages p ON p.id = v.page_id
     WHERE v.is_bot = 0 AND v.ts >= date('now', ?) ${linkId ? "AND p.link_id = ?" : ""}`,
    ...lp(since),
  )!.n;

  const bySource = all<{ source: string; clicks: number; unique: number }>(
    `SELECT source, COUNT(*) AS clicks, SUM(is_unique) AS "unique"
     FROM clicks c WHERE is_bot = 0 AND ts >= date('now', ?) ${linkFilter}
     GROUP BY source ORDER BY clicks DESC`,
    ...lp(since),
  );

  // Daily stacked series: known sources in fixed order, anything else folded into "other".
  const present = new Set(bySource.map((s) => s.source));
  const sources: string[] = SOURCE_ORDER.filter((s) => present.has(s));
  const hasDirect = present.has("direct");
  const hasOther = bySource.some((s) => s.source !== "direct" && !(SOURCE_ORDER as readonly string[]).includes(s.source));
  if (hasDirect) sources.push("direct");
  if (hasOther) sources.push("other");

  const rows = all<{ date: string; source: string; n: number }>(
    `SELECT date(ts) AS date, source, COUNT(*) AS n
     FROM clicks c WHERE is_bot = 0 AND ts >= date('now', ?) ${linkFilter}
     GROUP BY date(ts), source`,
    ...lp(since),
  );
  const dates = dateList(days);
  const byDate = new Map<string, Record<string, number | string>>();
  for (const d of dates) {
    const r: Record<string, number | string> = { date: d };
    for (const s of sources) r[s] = 0;
    byDate.set(d, r);
  }
  for (const r of rows) {
    const bucket = byDate.get(r.date);
    if (!bucket) continue;
    const key = sources.includes(r.source) ? r.source : "other";
    bucket[key] = (Number(bucket[key]) || 0) + r.n;
  }

  const shDaily = all<{ date: string; views: number }>(
    `SELECT date, SUM(views) AS views FROM shortener_stats
     WHERE date >= date('now', ?) ${linkId ? "AND link_id = ?" : ""} GROUP BY date`,
    ...lp(since),
  );
  const shMap = new Map(shDaily.map((r) => [r.date, r.views]));
  const compare = dates.map((d) => {
    const bucket = byDate.get(d)!;
    const tracked = sources.reduce((acc, s) => acc + (Number(bucket[s]) || 0), 0);
    return { date: d, tracked, shortener: shMap.get(d) ?? 0 };
  });

  const links = all<DashboardStats["links"][number]>(
    `SELECT l.id, l.title, l.slug,
       (SELECT COUNT(*) FROM clicks c WHERE c.link_id = l.id AND c.is_bot = 0 AND c.ts >= date('now', ?)) AS clicks,
       (SELECT COUNT(*) FROM clicks c WHERE c.link_id = l.id AND c.is_bot = 0 AND c.is_unique = 1 AND c.ts >= date('now', ?)) AS "unique",
       (SELECT COUNT(*) FROM clicks c WHERE c.link_id = l.id AND c.is_bot = 0 AND c.ts >= datetime('now', '-1 day')) AS last24h,
       (SELECT COALESCE(SUM(views), 0) FROM shortener_stats s WHERE s.link_id = l.id AND s.date >= date('now', ?)) AS shortenerViews,
       (SELECT COALESCE(SUM(earnings), 0) FROM shortener_stats s WHERE s.link_id = l.id AND s.date >= date('now', ?)) AS earnings,
       (SELECT COUNT(*) FROM posts p WHERE p.link_id = l.id AND p.status = 'published') AS posts
     FROM links l WHERE l.archived = 0 ${linkId ? "AND l.id = ?" : ""}
     ORDER BY clicks DESC, l.created_at DESC LIMIT 50`,
    ...(linkId ? [since, since, since, since, linkId] : [since, since, since, since]),
  );

  const recent = all<DashboardStats["recent"][number]>(
    `SELECT c.ts, c.source, l.title, c.is_bot, c.is_unique
     FROM clicks c JOIN links l ON l.id = c.link_id
     WHERE 1 = 1 ${linkFilter} ORDER BY c.id DESC LIMIT 15`,
    ...lp(),
  );

  return {
    days,
    linkId,
    totals: {
      clicks: t.clicks,
      unique: t.unique_,
      bots: t.bots,
      today,
      lastHour,
      shortenerViews: sh.views,
      earnings: sh.earnings,
      postsPublished,
      pageViews,
    },
    daily: dates.map((d) => byDate.get(d)!),
    sources,
    bySource,
    compare,
    links,
    recent,
    generatedAt: new Date().toISOString(),
  };
}
