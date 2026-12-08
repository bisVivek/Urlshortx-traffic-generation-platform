import Link from "next/link";
import { connection } from "next/server";
import { Badge, Card, Empty, Flash, PageHeader, btn, hint, input, label, table, td, th } from "@/components/ui";
import { all } from "@/lib/db";
import { fmtNumber } from "@/lib/util";
import { createLink } from "./actions";

type Row = { id: number; title: string; slug: string; target_url: string; topic: string; archived: number; clicks: number; last24h: number };

export default async function LinksPage({ searchParams }: PageProps<"/links">) {
  await connection();
  const sp = await searchParams;
  const showArchived = sp.archived === "1";
  const links = all<Row>(
    `SELECT l.id, l.title, l.slug, l.target_url, l.topic, l.archived,
       (SELECT COUNT(*) FROM clicks c WHERE c.link_id = l.id AND c.is_bot = 0) AS clicks,
       (SELECT COUNT(*) FROM clicks c WHERE c.link_id = l.id AND c.is_bot = 0 AND c.ts >= datetime('now', '-1 day')) AS last24h
     FROM links l WHERE l.archived = ? ORDER BY l.created_at DESC`,
    showArchived ? 1 : 0,
  );

  return (
    <>
      <PageHeader
        title="Links"
        description="Your urlshortx short links. Each one gets a tracked address so you can see which posts bring real visitors."
        actions={
          <Link href={showArchived ? "/links" : "/links?archived=1"} className="text-sm text-stone-600 hover:underline">
            {showArchived ? "Show active" : "Show archived"}
          </Link>
        }
      />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {links.length === 0 ? (
            <Empty>{showArchived ? "No archived links." : "No links yet. Add your first one on the right."}</Empty>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
              <table className={table}>
                <thead>
                  <tr>
                    <th className={th}>Title</th>
                    <th className={th}>Topic</th>
                    <th className={`${th} text-right`}>Clicks</th>
                    <th className={`${th} text-right`}>24h</th>
                  </tr>
                </thead>
                <tbody>
                  {links.map((l) => (
                    <tr key={l.id}>
                      <td className={td}>
                        <Link href={`/links/${l.id}`} className="font-medium text-stone-900 hover:underline">
                          {l.title}
                        </Link>
                        <div className="max-w-md truncate text-xs text-stone-500">{l.target_url}</div>
                      </td>
                      <td className={td}>{l.topic ? <Badge>{l.topic}</Badge> : <span className="text-stone-400">—</span>}</td>
                      <td className={`${td} text-right tabular-nums`}>{fmtNumber(l.clicks)}</td>
                      <td className={`${td} text-right tabular-nums`}>{fmtNumber(l.last24h)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <Card title="Add a link">
          <form action={createLink} className="space-y-3">
            <div>
              <label className={label}>Title</label>
              <input name="title" required className={input} placeholder="Free resume templates pack" />
            </div>
            <div>
              <label className={label}>Short link</label>
              <input name="target_url" required type="url" className={input} placeholder="https://urlshortx.com/abc123" />
              <p className={hint}>Copy it from your urlshortx dashboard.</p>
            </div>
            <div>
              <label className={label}>Topic</label>
              <input name="topic" className={input} placeholder="careers, job search" />
            </div>
            <div>
              <label className={label}>What’s behind the link?</label>
              <textarea name="description" rows={3} className={input} placeholder="Describe what people get. Used to write posts and find communities." />
            </div>
            <div>
              <label className={label}>Keywords</label>
              <input name="keywords" className={input} placeholder="resume, cv template, job hunting" />
            </div>
            <button className={btn}>Add link</button>
          </form>
        </Card>
      </div>
    </>
  );
}
