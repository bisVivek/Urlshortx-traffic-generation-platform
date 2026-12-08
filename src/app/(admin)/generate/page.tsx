import Link from "next/link";
import { connection } from "next/server";
import { CopyButton } from "@/components/copy-button";
import { Badge, Card, Empty, Flash, Notice, PageHeader, btn, btnSecondary, hint, input, label } from "@/components/ui";
import { claudeConfigured, CLAUDE_MODEL } from "@/lib/claude";
import { all, get } from "@/lib/db";
import { renderPostContent } from "@/lib/tracking";
import { PLATFORMS, type Link as LinkRow, type Post } from "@/lib/types";
import { generatePosts } from "./actions";

export default async function GeneratePage({ searchParams }: PageProps<"/generate">) {
  await connection();
  const sp = await searchParams;
  const links = all<LinkRow>("SELECT * FROM links WHERE archived = 0 ORDER BY created_at DESC");
  const linkId = Number(sp.link) || links[0]?.id;
  const link = linkId ? get<LinkRow>("SELECT * FROM links WHERE id = ?", linkId) : undefined;
  const pages = link
    ? all<{ id: number; title: string }>("SELECT id, title FROM pages WHERE link_id = ? AND published = 1 ORDER BY created_at DESC", link.id)
    : [];
  const batchIds = String(sp.batch || "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 50);
  const batch = batchIds.length
    ? all<Post>(`SELECT * FROM posts WHERE id IN (${batchIds.map(() => "?").join(",")}) ORDER BY platform, id`, ...batchIds)
    : [];
  const claude = claudeConfigured();

  if (links.length === 0) {
    return (
      <>
        <PageHeader title="Write posts" />
        <Empty>
          Add a link first. <Link href="/links" className="text-teal-700 underline">Go to Links</Link>
        </Empty>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Write posts"
        description="Drafts go to the post queue. Nothing is published until you approve it."
      />
      <Flash ok={sp.ok} error={sp.error} />
      {!claude && (
        <Notice>
          Claude isn’t connected, so posts are made from simple templates. Add <code>ANTHROPIC_API_KEY</code> to <code>.env.local</code> for
          better posts (see Settings).
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card title="What to write" className="lg:col-span-2">
          <form action={generatePosts} className="space-y-4">
            <div>
              <label className={label}>Link</label>
              <select name="link_id" defaultValue={link?.id} className={input}>
                {links.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
              {link && !link.description && (
                <p className="mt-1 text-xs text-amber-700">
                  This link has no description. Posts will be vague.{" "}
                  <Link href={`/links/${link.id}`} className="underline">
                    Add one
                  </Link>
                  .
                </p>
              )}
            </div>

            <fieldset>
              <legend className={label}>Platforms</legend>
              <div className="grid grid-cols-2 gap-1.5">
                {PLATFORMS.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm text-stone-700">
                    <input type="checkbox" name="platforms" value={p.id} defaultChecked={p.id === "telegram" || p.id === "reddit"} />
                    {p.label}
                    {!p.auto && <span className="text-xs text-stone-400">(you post)</span>}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={label}>Variants each</label>
                <select name="variants" defaultValue="2" className={input} disabled={!claude}>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                </select>
              </div>
              <div>
                <label className={label}>Tone</label>
                <select name="tone" className={input} disabled={!claude}>
                  <option value="friendly and plain">Friendly</option>
                  <option value="helpful and informative">Informative</option>
                  <option value="casual, like talking to a friend">Casual</option>
                  <option value="professional">Professional</option>
                </select>
              </div>
            </div>

            <div>
              <label className={label}>Who is it for? (optional)</label>
              <input name="audience" className={input} placeholder="students preparing for exams" disabled={!claude} />
            </div>
            <div>
              <label className={label}>Community (optional)</label>
              <input name="community" className={input} placeholder="r/resumes or a Telegram group name" />
              <p className={hint}>For Reddit, put the subreddit here so the Open button goes straight to it.</p>
            </div>
            {pages.length > 0 && (
              <div>
                <label className={label}>Send people to</label>
                <select name="page_id" className={input} defaultValue="">
                  <option value="">The short link directly</option>
                  {pages.map((p) => (
                    <option key={p.id} value={p.id}>
                      Landing page: {p.title}
                    </option>
                  ))}
                </select>
                <p className={hint}>Platforms that block short links usually accept a normal page.</p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button className={btn} name="mode" value={claude ? "claude" : "templates"}>
                {claude ? "Write with Claude" : "Make drafts from templates"}
              </button>
              {claude && (
                <button className={btnSecondary} name="mode" value="templates">
                  Use templates
                </button>
              )}
            </div>
            {claude && <p className={hint}>Uses {CLAUDE_MODEL}. Takes 10–40 seconds.</p>}
          </form>
        </Card>

        <div className="lg:col-span-3">
          <Card
            title={batch.length ? "Just written" : "Drafts appear here"}
            actions={
              <Link href="/queue" className="text-xs font-medium text-teal-700 hover:underline">
                Review in queue
              </Link>
            }
          >
            {batch.length === 0 ? (
              <p className="text-sm text-stone-500">
                Pick a link and platforms, then write. Every post includes your link once and makes no claims beyond your description.
              </p>
            ) : (
              <ul className="space-y-4">
                {batch.map((p) => {
                  const text = renderPostContent(p);
                  return (
                    <li key={p.id} className="rounded-md border border-stone-200 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <Badge tone="teal">{PLATFORMS.find((x) => x.id === p.platform)?.label ?? p.platform}</Badge>
                          <span className="text-xs text-stone-400">{text.length} characters</span>
                        </span>
                        <CopyButton text={p.title ? `${p.title}\n\n${text}` : text} />
                      </div>
                      {p.title && <div className="mb-1 font-medium text-stone-900">{p.title}</div>}
                      <p className="whitespace-pre-wrap text-sm text-stone-700">{text}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
