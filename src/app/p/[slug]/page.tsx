import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { connection } from "next/server";
import { get, run } from "@/lib/db";
import { renderMarkdown, markdownExcerpt } from "@/lib/markdown";
import { cleanSource, clientIp, isBot, trackedLinkUrl, visitorHash } from "@/lib/tracking";
import type { Link, Page } from "@/lib/types";

function loadPage(slug: string): Page | undefined {
  return get<Page>("SELECT * FROM pages WHERE slug = ? AND published = 1", slug);
}

export async function generateMetadata({ params }: PageProps<"/p/[slug]">): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  const page = loadPage(slug);
  if (!page) return { title: "Not found" };
  const description = page.summary || markdownExcerpt(page.body);
  return {
    title: { absolute: page.title },
    description,
    openGraph: { title: page.title, description, type: "article" },
    twitter: { card: "summary", title: page.title, description },
  };
}

export default async function PublicPage({ params, searchParams }: PageProps<"/p/[slug]">) {
  await connection();
  const { slug } = await params;
  const sp = await searchParams;
  const page = loadPage(slug);
  if (!page) notFound();

  const link = page.link_id ? get<Link>("SELECT * FROM links WHERE id = ?", page.link_id) : undefined;

  // Record the view. Raw IPs are never stored, only a salted hash.
  try {
    const h = await headers();
    const ua = h.get("user-agent") || "";
    run(
      "INSERT INTO page_views (page_id, visitor_hash, referrer, source, is_bot) VALUES (?, ?, ?, ?, ?)",
      page.id,
      visitorHash(clientIp(h), ua),
      (h.get("referer") || "").slice(0, 500),
      cleanSource(typeof sp.s === "string" ? sp.s : null),
      isBot(ua) ? 1 : 0,
    );
  } catch {
    // Never break the page because of analytics.
  }

  const cta = link ? trackedLinkUrl(link, "page") : null;

  return (
    <div className="min-h-screen bg-white">
      <main className="mx-auto max-w-2xl px-5 py-12 sm:py-16">
        <article>
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-stone-900 sm:text-4xl">{page.title}</h1>
          {page.summary && <p className="mt-3 text-lg leading-relaxed text-stone-600">{page.summary}</p>}
          <div
            className="prose-lite mt-8 text-[17px] text-stone-800"
            dangerouslySetInnerHTML={{ __html: renderMarkdown(page.body) }}
          />
        </article>
        {cta && (
          <div className="mt-10 rounded-lg border border-stone-200 bg-stone-50 p-5">
            <a
              href={cta}
              rel="nofollow noopener"
              className="inline-flex items-center justify-center rounded-md bg-teal-700 px-5 py-2.5 text-base font-medium text-white hover:bg-teal-800"
            >
              {page.cta_text || "Open the link"}
            </a>
            <p className="mt-2 text-xs text-stone-500">This button opens an external link shared by the author of this page.</p>
          </div>
        )}
      </main>
    </div>
  );
}
