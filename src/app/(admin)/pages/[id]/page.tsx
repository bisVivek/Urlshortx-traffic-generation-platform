import NextLink from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { all, get } from "@/lib/db";
import { claudeConfigured } from "@/lib/claude";
import { renderMarkdown } from "@/lib/markdown";
import { pageStats } from "@/lib/page-stats";
import { pageUrl, publicBaseUrl } from "@/lib/tracking";
import { fmtNumber, pct } from "@/lib/util";
import type { Link, Page } from "@/lib/types";
import { Badge, Card, Flash, Notice, PageHeader, Stat, btn, btnDanger, btnLink, btnSecondary, hint, input, label } from "@/components/ui";
import { deletePageAction, redraftAction, updatePageAction } from "../actions";

export const metadata = { title: "Edit landing page" };

export default async function EditPage({ params, searchParams }: PageProps<"/pages/[id]">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const page = get<Page>("SELECT * FROM pages WHERE id = ?", Number(id) || 0);
  if (!page) notFound();

  const links = all<Link>("SELECT * FROM links WHERE archived = 0 OR id = ? ORDER BY created_at DESC", page.link_id ?? 0);
  const link = links.find((l) => l.id === page.link_id);
  const stats = pageStats(page);
  const base = publicBaseUrl();
  const url = pageUrl(page);
  const hasClaude = claudeConfigured();

  return (
    <>
      <PageHeader
        title={page.title}
        description={
          <span className="flex items-center gap-2">
            {page.published ? <Badge tone="green">Published</Badge> : <Badge>Draft</Badge>}
            <span className="font-mono text-xs">/p/{page.slug}</span>
          </span>
        }
        actions={
          <NextLink href="/pages" className={btnSecondary}>
            All pages
          </NextLink>
        }
      />
      <Flash ok={sp.ok} error={sp.error} />

      {!base ? (
        <Notice tone="blue">
          Set <code className="font-mono">PUBLIC_BASE_URL</code> to the public address of this app to get a shareable
          URL for this page.
        </Notice>
      ) : page.published && url ? (
        <Notice tone="blue">
          Public URL:{" "}
          <a href={url} target="_blank" rel="noopener noreferrer" className={btnLink}>
            {url}
          </a>
        </Notice>
      ) : null}
      {page.published && !page.link_id && (
        <Notice>This page has no link attached, so visitors won&apos;t see a button.</Notice>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Page views" value={fmtNumber(stats.views)} sub={`${fmtNumber(stats.bots)} bot visits filtered`} />
        <Stat label="Unique visitors" value={fmtNumber(stats.unique)} />
        <Stat label="Button clicks" value={fmtNumber(stats.clicks)} sub="clicks via this page's link" />
        <Stat label="Click-through rate" value={pct(stats.clicks, stats.unique)} sub="clicks ÷ unique visitors" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Edit">
          <form action={updatePageAction} className="space-y-3">
            <input type="hidden" name="id" value={page.id} />
            <div>
              <label className={label} htmlFor="title">
                Title
              </label>
              <input id="title" name="title" required className={input} defaultValue={page.title} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="slug">
                  Slug
                </label>
                <input id="slug" name="slug" className={`${input} font-mono`} defaultValue={page.slug} />
                <p className={hint}>Changing it breaks links already shared.</p>
              </div>
              <div>
                <label className={label} htmlFor="link_id">
                  Link
                </label>
                <select id="link_id" name="link_id" className={input} defaultValue={page.link_id ?? ""}>
                  <option value="">— No link —</option>
                  {links.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className={label} htmlFor="summary">
                Summary
              </label>
              <input id="summary" name="summary" className={input} defaultValue={page.summary} />
              <p className={hint}>Shown under the title and used as the search/preview description.</p>
            </div>
            <div>
              <label className={label} htmlFor="body">
                Content (markdown)
              </label>
              <textarea id="body" name="body" rows={18} className={`${input} font-mono text-xs leading-5`} defaultValue={page.body} />
              <p className={hint}>Supports ## headings, - lists, 1. lists, **bold**, *italic*, `code` and [text](https://…) links.</p>
            </div>
            <div>
              <label className={label} htmlFor="cta_text">
                Button text
              </label>
              <input id="cta_text" name="cta_text" className={input} defaultValue={page.cta_text} />
            </div>
            <label className="flex items-center gap-2 text-sm text-stone-700">
              <input type="checkbox" name="published" defaultChecked={!!page.published} className="h-4 w-4 accent-teal-700" />
              Published (visible to anyone with the URL)
            </label>
            <button className={btn}>Save</button>
          </form>

          <div className="mt-6 flex flex-wrap items-end gap-3 border-t border-stone-100 pt-4">
            {hasClaude && (
              <form action={redraftAction} className="flex flex-1 flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={page.id} />
                <div className="min-w-48 flex-1">
                  <label className={label} htmlFor="topic">
                    Rewrite with Claude
                  </label>
                  <input id="topic" name="topic" className={input} placeholder={link?.topic || "Topic"} />
                </div>
                <button className={btnSecondary}>Replace with new draft</button>
              </form>
            )}
            <form action={deletePageAction}>
              <input type="hidden" name="id" value={page.id} />
              <button className={btnDanger}>Delete page</button>
            </form>
          </div>
        </Card>

        <Card title="Preview">
          <article>
            <h1 className="text-2xl font-semibold leading-tight text-stone-900">{page.title}</h1>
            {page.summary && <p className="mt-2 text-stone-600">{page.summary}</p>}
            <div className="prose-lite mt-4 text-[15px] text-stone-800" dangerouslySetInnerHTML={{ __html: renderMarkdown(page.body) }} />
            {link && (
              <div className="mt-6 border-t border-stone-100 pt-4">
                <span className={`${btn} pointer-events-none`}>{page.cta_text || "Open the link"}</span>
                <p className={hint}>Goes to: {link.target_url}</p>
              </div>
            )}
          </article>
        </Card>
      </div>
    </>
  );
}
