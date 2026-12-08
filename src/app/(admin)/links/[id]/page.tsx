import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CopyButton } from "@/components/copy-button";
import { Badge, Card, Flash, Notice, PageHeader, Stat, btn, btnDanger, btnSecondary, hint, input, label, table, td, th } from "@/components/ui";
import { all, get } from "@/lib/db";
import { publicBaseUrl, trackedLinkUrl } from "@/lib/tracking";
import type { Link as LinkRow, Post } from "@/lib/types";
import { fmtDateTime, fmtNumber, pct } from "@/lib/util";
import { addShortenerStats, deleteLink, deleteShortenerStats, setArchived, updateLink } from "../actions";

const SHARE_SOURCES = ["telegram", "reddit", "x", "discord", "facebook", "whatsapp", "pinterest"];

export default async function LinkDetail({ params, searchParams }: PageProps<"/links/[id]">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const link = get<LinkRow>("SELECT * FROM links WHERE id = ?", Number(id));
  if (!link) notFound();

  const totals = get<{ clicks: number; uniq: number; bots: number; d1: number }>(
    `SELECT COALESCE(SUM(is_bot = 0), 0) AS clicks, COALESCE(SUM(is_bot = 0 AND is_unique = 1), 0) AS uniq,
            COALESCE(SUM(is_bot), 0) AS bots,
            COALESCE(SUM(is_bot = 0 AND ts >= datetime('now', '-1 day')), 0) AS d1
     FROM clicks WHERE link_id = ?`,
    link.id,
  )!;
  const bySource = all<{ source: string; clicks: number; uniq: number }>(
    `SELECT source, COUNT(*) AS clicks, SUM(is_unique) AS uniq FROM clicks
     WHERE link_id = ? AND is_bot = 0 GROUP BY source ORDER BY clicks DESC`,
    link.id,
  );
  const byPost = all<{ post_id: number; platform: string; community: string; clicks: number; uniq: number; published_at: string | null }>(
    `SELECT c.post_id, p.platform, p.community, p.published_at, COUNT(*) AS clicks, SUM(c.is_unique) AS uniq
     FROM clicks c JOIN posts p ON p.id = c.post_id
     WHERE c.link_id = ? AND c.is_bot = 0 GROUP BY c.post_id ORDER BY clicks DESC LIMIT 20`,
    link.id,
  );
  const shStats = all<{ id: number; date: string; views: number; earnings: number; note: string }>(
    "SELECT id, date, views, earnings, note FROM shortener_stats WHERE link_id = ? ORDER BY date DESC LIMIT 60",
    link.id,
  );
  const shTotal = shStats.reduce((a, r) => ({ views: a.views + r.views, earnings: a.earnings + r.earnings }), { views: 0, earnings: 0 });
  const posts = all<Post>("SELECT * FROM posts WHERE link_id = ? ORDER BY created_at DESC LIMIT 10", link.id);
  const base = publicBaseUrl();
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader
        title={link.title}
        description={
          <a href={link.target_url} target="_blank" rel="noreferrer" className="break-all text-teal-700 hover:underline">
            {link.target_url}
          </a>
        }
        actions={
          <>
            <Link href={`/generate?link=${link.id}`} className={btn}>
              Write posts
            </Link>
            <Link href={`/audience?link=${link.id}`} className={btnSecondary}>
              Find communities
            </Link>
          </>
        }
      />
      <Flash ok={sp.ok} error={sp.error} />
      {link.archived ? <Notice>This link is archived. Its tracked address still redirects.</Notice> : null}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Real clicks (all time)" value={fmtNumber(totals.clicks)} sub={`${fmtNumber(totals.uniq)} unique`} />
        <Stat label="Last 24 hours" value={fmtNumber(totals.d1)} />
        <Stat label="urlshortx views (entered)" value={fmtNumber(shTotal.views)} sub={`${pct(shTotal.views, totals.clicks)} of tracked clicks`} />
        <Stat label="Earnings (entered)" value={`$${shTotal.earnings.toFixed(2)}`} sub={`${fmtNumber(totals.bots)} bot hits filtered`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Tracked addresses">
          {base ? (
            <>
              <p className="mb-3 text-sm text-stone-600">
                Share these instead of the raw short link. Each one records the visit, then forwards to urlshortx.
              </p>
              <ul className="space-y-2">
                {SHARE_SOURCES.map((s) => {
                  const url = trackedLinkUrl(link, s);
                  return (
                    <li key={s} className="flex items-center gap-2">
                      <span className="w-20 shrink-0 text-xs capitalize text-stone-500">{s}</span>
                      <code className="min-w-0 flex-1 truncate rounded bg-stone-50 px-2 py-1 text-xs">{url}</code>
                      <CopyButton text={url} />
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="text-sm text-stone-600">
              Click tracking needs a public address for this app. Until you set one in{" "}
              <Link href="/settings" className="text-teal-700 underline">
                Settings
              </Link>
              , posts use the raw short link and only urlshortx counts the visits.
            </p>
          )}
        </Card>

        <Card title="Clicks by source">
          {bySource.length === 0 ? (
            <p className="text-sm text-stone-500">No real clicks yet.</p>
          ) : (
            <table className={table}>
              <thead>
                <tr>
                  <th className={th}>Source</th>
                  <th className={`${th} text-right`}>Clicks</th>
                  <th className={`${th} text-right`}>Unique</th>
                </tr>
              </thead>
              <tbody>
                {bySource.map((s) => (
                  <tr key={s.source}>
                    <td className={`${td} capitalize`}>{s.source}</td>
                    <td className={`${td} text-right tabular-nums`}>{fmtNumber(s.clicks)}</td>
                    <td className={`${td} text-right tabular-nums`}>{fmtNumber(s.uniq)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {byPost.length > 0 && (
            <>
              <h3 className="mb-2 mt-5 text-xs font-semibold text-stone-500">Best posts</h3>
              <table className={table}>
                <tbody>
                  {byPost.map((p) => (
                    <tr key={p.post_id}>
                      <td className={td}>
                        <Badge>{p.platform}</Badge> <span className="text-stone-600">{p.community}</span>
                        <div className="text-xs text-stone-400">Post #{p.post_id} · {fmtDateTime(p.published_at)}</div>
                      </td>
                      <td className={`${td} text-right tabular-nums`}>{fmtNumber(p.clicks)} clicks</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </Card>

        <Card title="urlshortx numbers">
          <p className="mb-3 text-sm text-stone-600">
            Copy each day’s views and earnings for this link from your urlshortx dashboard. Saving the same date again replaces it.
          </p>
          <form action={addShortenerStats} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <input type="hidden" name="link_id" value={link.id} />
            <div>
              <label className={label}>Date</label>
              <input type="date" name="date" defaultValue={today} className={input} required />
            </div>
            <div>
              <label className={label}>Views</label>
              <input type="number" name="views" min={0} className={input} required />
            </div>
            <div>
              <label className={label}>Earnings ($)</label>
              <input type="number" name="earnings" min={0} step="0.0001" className={input} defaultValue={0} />
            </div>
            <div className="flex items-end">
              <button className={btn}>Save</button>
            </div>
          </form>
          {shStats.length > 0 && (
            <table className={`${table} mt-4`}>
              <thead>
                <tr>
                  <th className={th}>Date</th>
                  <th className={`${th} text-right`}>Views</th>
                  <th className={`${th} text-right`}>Earnings</th>
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody>
                {shStats.map((r) => (
                  <tr key={r.id}>
                    <td className={td}>{r.date}</td>
                    <td className={`${td} text-right tabular-nums`}>{fmtNumber(r.views)}</td>
                    <td className={`${td} text-right tabular-nums`}>${r.earnings.toFixed(4)}</td>
                    <td className={`${td} text-right`}>
                      <form action={deleteShortenerStats}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="link_id" value={link.id} />
                        <button className="text-xs text-stone-400 hover:text-red-700">Remove</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card
          title="Recent posts"
          actions={
            <Link href="/queue" className="text-xs text-teal-700 hover:underline">
              Open queue
            </Link>
          }
        >
          {posts.length === 0 ? (
            <p className="text-sm text-stone-500">
              No posts yet.{" "}
              <Link href={`/generate?link=${link.id}`} className="text-teal-700 underline">
                Write some
              </Link>
              .
            </p>
          ) : (
            <ul className="space-y-2 text-sm">
              {posts.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-3 border-b border-stone-100 pb-2">
                  <span className="min-w-0">
                    <Badge>{p.platform}</Badge> <span className="text-stone-700">{p.content.slice(0, 90)}…</span>
                  </span>
                  <Badge tone={p.status === "published" ? "green" : p.status === "failed" ? "red" : p.status === "approved" ? "blue" : "neutral"}>
                    {p.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Details" className="lg:col-span-2">
          <form action={updateLink} className="grid gap-3 md:grid-cols-2">
            <input type="hidden" name="id" value={link.id} />
            <div>
              <label className={label}>Title</label>
              <input name="title" defaultValue={link.title} className={input} />
            </div>
            <div>
              <label className={label}>Short link</label>
              <input name="target_url" defaultValue={link.target_url} className={input} />
            </div>
            <div>
              <label className={label}>Topic</label>
              <input name="topic" defaultValue={link.topic} className={input} />
            </div>
            <div>
              <label className={label}>Keywords</label>
              <input name="keywords" defaultValue={link.keywords} className={input} />
            </div>
            <div className="md:col-span-2">
              <label className={label}>What’s behind the link?</label>
              <textarea name="description" rows={3} defaultValue={link.description} className={input} />
              <p className={hint}>Tracking address: /go/{link.slug}</p>
            </div>
            <div className="flex flex-wrap gap-2 md:col-span-2">
              <button className={btn}>Save changes</button>
            </div>
          </form>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-100 pt-4">
            <form action={setArchived}>
              <input type="hidden" name="id" value={link.id} />
              <input type="hidden" name="archived" value={link.archived ? 0 : 1} />
              <button className={btnSecondary}>{link.archived ? "Restore" : "Archive"}</button>
            </form>
            <form action={deleteLink}>
              <input type="hidden" name="id" value={link.id} />
              <button className={btnDanger}>Delete link and its history</button>
            </form>
          </div>
        </Card>
      </div>
    </>
  );
}
