import NextLink from "next/link";
import { connection } from "next/server";
import { all } from "@/lib/db";
import { pageStats } from "@/lib/page-stats";
import { pageUrl, publicBaseUrl } from "@/lib/tracking";
import { fmtDateTime, fmtNumber, pct } from "@/lib/util";
import type { Page } from "@/lib/types";
import { Badge, Empty, Flash, Notice, PageHeader, btn, btnLink, table, td, th } from "@/components/ui";

export const metadata = { title: "Landing pages" };

type Row = Page & { link_title: string | null };

export default async function PagesList({ searchParams }: PageProps<"/pages">) {
  await connection();
  const sp = await searchParams;
  const pages = all<Row>(
    `SELECT p.*, l.title AS link_title FROM pages p LEFT JOIN links l ON l.id = p.link_id ORDER BY p.updated_at DESC`,
  );
  const base = publicBaseUrl();

  return (
    <>
      <PageHeader
        title="Landing pages"
        description="Short, useful articles that carry your link. Many communities block bare short links but accept a real page, and pages can be found through search over time."
        actions={
          <NextLink href="/pages/new" className={btn}>
            New page
          </NextLink>
        }
      />
      <Flash ok={sp.ok} error={sp.error} />
      {!base && (
        <Notice tone="blue">
          Pages are served at <code className="font-mono">/p/&lt;slug&gt;</code>. Set{" "}
          <code className="font-mono">PUBLIC_BASE_URL</code> (in Settings or <code className="font-mono">.env.local</code>)
          to the public address of this app so visitors can reach them.
        </Notice>
      )}

      {pages.length === 0 ? (
        <Empty>No landing pages yet. Create one and let Claude write a first draft.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
          <table className={table}>
            <thead>
              <tr>
                <th className={th}>Page</th>
                <th className={th}>Link</th>
                <th className={th}>Status</th>
                <th className={`${th} text-right`}>Unique views</th>
                <th className={`${th} text-right`}>Clicks</th>
                <th className={`${th} text-right`}>CTR</th>
                <th className={th}>Updated</th>
              </tr>
            </thead>
            <tbody>
              {pages.map((p) => {
                const s = pageStats(p);
                const url = p.published ? pageUrl(p) : null;
                return (
                  <tr key={p.id}>
                    <td className={td}>
                      <NextLink href={`/pages/${p.id}`} className="font-medium text-stone-900 hover:underline">
                        {p.title}
                      </NextLink>
                      <div className="text-xs text-stone-500">
                        {url ? (
                          <a href={url} target="_blank" rel="noopener noreferrer" className={btnLink}>
                            /p/{p.slug}
                          </a>
                        ) : (
                          <>/p/{p.slug}</>
                        )}
                      </div>
                    </td>
                    <td className={td}>{p.link_title || <span className="text-stone-400">None</span>}</td>
                    <td className={td}>{p.published ? <Badge tone="green">Published</Badge> : <Badge>Draft</Badge>}</td>
                    <td className={`${td} text-right tabular-nums`}>{fmtNumber(s.unique)}</td>
                    <td className={`${td} text-right tabular-nums`}>{fmtNumber(s.clicks)}</td>
                    <td className={`${td} text-right tabular-nums`}>{pct(s.clicks, s.unique)}</td>
                    <td className={`${td} whitespace-nowrap text-stone-500`}>{fmtDateTime(p.updated_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
