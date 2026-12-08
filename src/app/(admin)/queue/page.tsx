import Link from "next/link";
import { connection } from "next/server";
import { all } from "@/lib/db";
import { AUTO_PLATFORMS, describeNextSlot } from "@/lib/publisher";
import { renderPostContent } from "@/lib/tracking";
import { PLATFORMS, type Channel, type Post, type PostStatus } from "@/lib/types";
import { Badge, Card, Empty, Flash, Notice, PageHeader, btn, btnDanger, btnSecondary, input, label } from "@/components/ui";
import {
  approvePost,
  backToDraft,
  deletePost,
  markPosted,
  publishNowAction,
  rejectPost,
  retryPost,
  runQueue,
  savePost,
} from "./actions";
import { CopyButton, LocalTime, ScheduleInput } from "./client";

export const metadata = { title: "Post queue" };

const TABS: { id: PostStatus; label: string }[] = [
  { id: "draft", label: "Drafts" },
  { id: "approved", label: "Approved" },
  { id: "published", label: "Published" },
  { id: "failed", label: "Failed" },
  { id: "rejected", label: "Rejected" },
];

type Row = Post & { link_title: string; channel_name: string | null };

function isAuto(platform: string) {
  return (AUTO_PLATFORMS as readonly string[]).includes(platform);
}

function platformLabel(id: string) {
  return PLATFORMS.find((p) => p.id === id)?.label ?? id;
}

/** Where to post a manual-platform post by hand. */
function openUrl(post: Post, text: string, url: string, linkTitle: string): string {
  const title = post.title || linkTitle;
  const bodyWithoutUrl = text.split(url).join("").trim();
  switch (post.platform) {
    case "reddit": {
      const sub = post.community.replace(/^\/?r\//i, "").replace(/[^A-Za-z0-9_]/g, "");
      const q = new URLSearchParams({ title, url });
      return sub ? `https://www.reddit.com/r/${sub}/submit?${q}` : `https://www.reddit.com/submit?${q}`;
    }
    case "x":
      return `https://x.com/intent/post?${new URLSearchParams({ text })}`;
    case "whatsapp":
      return `https://wa.me/?${new URLSearchParams({ text })}`;
    case "pinterest":
      return `https://www.pinterest.com/pin-builder/?${new URLSearchParams({ url, description: bodyWithoutUrl.slice(0, 500) })}`;
    default:
      return url;
  }
}

export default async function QueuePage({ searchParams }: PageProps<"/queue">) {
  await connection();
  const sp = await searchParams;
  const status: PostStatus = TABS.some((t) => t.id === sp.status) ? (sp.status as PostStatus) : "draft";

  const counts = Object.fromEntries(
    all<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM posts GROUP BY status").map((r) => [r.status, r.n]),
  ) as Record<string, number>;

  const order = status === "published" ? "p.published_at DESC" : status === "approved" ? "COALESCE(p.scheduled_at, p.created_at) ASC" : "p.created_at DESC";
  const posts = all<Row>(
    `SELECT p.*, l.title AS link_title, c.name AS channel_name
     FROM posts p JOIN links l ON l.id = p.link_id LEFT JOIN channels c ON c.id = p.channel_id
     WHERE p.status = ? ORDER BY ${order} LIMIT 200`,
    status,
  );
  const channels = all<Channel>("SELECT * FROM channels ORDER BY name");
  const channelById = new Map(channels.map((c) => [c.id, c]));

  return (
    <div>
      <PageHeader
        title="Post queue"
        description="Review every post before it goes out. Approved posts for Telegram, Discord and Facebook are published automatically at each channel's pace; posts for other sites are yours to post with one click."
        actions={
          <form action={runQueue}>
            <input type="hidden" name="tab" value={status} />
            <button className={btnSecondary}>Run queue now</button>
          </form>
        }
      />
      <Flash ok={sp.ok} error={sp.error} />
      {channels.length === 0 && (
        <Notice tone="blue">
          No channels yet, so nothing can be published automatically. <Link href="/channels" className="underline">Add a channel</Link>.
        </Notice>
      )}

      <nav className="mb-4 flex flex-wrap gap-1 border-b border-stone-200">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/queue?status=${t.id}`}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${
              t.id === status ? "border-stone-900 font-medium text-stone-900" : "border-transparent text-stone-500 hover:text-stone-800"
            }`}
          >
            {t.label} <span className="tabular-nums text-stone-400">{counts[t.id] ?? 0}</span>
          </Link>
        ))}
      </nav>

      {posts.length === 0 && (
        <Empty>
          {status === "draft" ? (
            <>
              No drafts. <Link href="/generate" className="text-teal-700 underline">Write some posts</Link>.
            </>
          ) : (
            "Nothing here."
          )}
        </Empty>
      )}

      <div className="space-y-4">
        {posts.map((post) => (
          <PostCard key={post.id} post={post} status={status} channels={channels} channel={post.channel_id ? channelById.get(post.channel_id) : undefined} />
        ))}
      </div>
    </div>
  );
}

function PostCard({ post, status, channels, channel }: { post: Row; status: PostStatus; channels: Channel[]; channel?: Channel }) {
  const auto = isAuto(post.platform);
  const text = renderPostContent(post);
  const url = renderPostContent({ ...post, content: "{link}" });
  const matching = channels.filter((c) => c.platform === post.platform);
  const hidden = (
    <>
      <input type="hidden" name="id" value={post.id} />
      <input type="hidden" name="tab" value={status} />
    </>
  );

  const header = (
    <span className="flex flex-wrap items-center gap-2">
      <Badge tone="teal">{platformLabel(post.platform)}</Badge>
      <span className="font-medium text-stone-800">{post.link_title}</span>
      {post.community && <span className="text-stone-500">· {post.community}</span>}
      {post.channel_name && <span className="text-stone-500">· {post.channel_name}</span>}
      {post.page_id && <Badge tone="blue">via landing page</Badge>}
    </span>
  );

  const meta = (
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500">
      <span>Created <LocalTime utc={post.created_at} /></span>
      {post.scheduled_at && <span>Scheduled <LocalTime utc={post.scheduled_at} /></span>}
      {post.published_at && <span>Published <LocalTime utc={post.published_at} /></span>}
      {post.external_id && <span>Message id {post.external_id}</span>}
    </div>
  );

  const manualTools = !auto && (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <CopyButton text={text} className={btnSecondary} />
      <a href={openUrl(post, text, url, post.link_title)} target="_blank" rel="noopener noreferrer" className={btnSecondary}>
        Open {platformLabel(post.platform)}
      </a>
      <form action={markPosted}>
        {hidden}
        <button className={btn}>Mark as posted</button>
      </form>
    </div>
  );

  if (status === "draft") {
    return (
      <Card title={header}>
        <form className="space-y-3">
          {hidden}
          {post.platform === "reddit" && (
            <div>
              <label className={label}>Title</label>
              <input name="title" defaultValue={post.title} className={input} />
            </div>
          )}
          {post.platform !== "reddit" && <input type="hidden" name="title" value={post.title} />}
          <div>
            <label className={label}>Text</label>
            <textarea name="content" defaultValue={post.content} rows={Math.min(12, Math.max(4, post.content.split("\n").length + 1))} className={`${input} font-mono text-[13px]`} />
            <p className="mt-1 text-xs text-stone-500">
              {"{link}"} is replaced with the link when the post goes out. {post.content.length} characters
              {PLATFORMS.find((p) => p.id === post.platform)?.maxLen ? ` (limit ${PLATFORMS.find((p) => p.id === post.platform)!.maxLen})` : ""}.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {auto ? (
              <div>
                <label className={label}>Channel</label>
                <select name="channel_id" defaultValue={post.channel_id ?? ""} className={input}>
                  <option value="">Choose…</option>
                  {matching.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.enabled ? "" : " (off)"}
                    </option>
                  ))}
                </select>
                {matching.length === 0 && <p className="mt-1 text-xs text-amber-700">No {platformLabel(post.platform)} channel yet.</p>}
              </div>
            ) : (
              <div>
                <label className={label}>Community</label>
                <input name="community" defaultValue={post.community} placeholder={post.platform === "reddit" ? "r/subreddit" : ""} className={input} />
              </div>
            )}
            {auto && <input type="hidden" name="community" value={post.community} />}
            <div>
              <label className={label}>Schedule (optional)</label>
              <ScheduleInput name="scheduled_at" utcValue={post.scheduled_at} className={input} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button formAction={approvePost} className={btn}>
              Approve
            </button>
            <button formAction={savePost} className={btnSecondary}>
              Save draft
            </button>
            <button formAction={rejectPost} className={btnSecondary}>
              Reject
            </button>
            <button formAction={deletePost} className={btnDanger}>
              Delete
            </button>
          </div>
        </form>
        {!auto && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium text-teal-700">Preview and post it yourself</summary>
            <pre className="mt-2 whitespace-pre-wrap rounded-md bg-stone-50 p-3 text-[13px] text-stone-800">{text}</pre>
            {manualTools}
          </details>
        )}
        {meta}
      </Card>
    );
  }

  return (
    <Card title={header}>
      {post.title && <div className="mb-1 text-sm font-medium text-stone-800">{post.title}</div>}
      <pre className="whitespace-pre-wrap rounded-md bg-stone-50 p-3 text-[13px] text-stone-800">{text}</pre>

      {status === "failed" && post.error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{post.error}</p>}

      {status === "approved" && auto && (
        <p className="mt-3 text-sm text-stone-600">
          {describeNextSlot(post, channel)}
        </p>
      )}

      {status === "approved" && !auto && manualTools}
      {status === "failed" && !auto && manualTools}

      <div className="mt-3 flex flex-wrap gap-2">
        {status === "approved" && auto && (
          <form action={publishNowAction}>
            {hidden}
            <button className={btn}>Publish now</button>
          </form>
        )}
        {status === "failed" && (
          <form action={retryPost}>
            {hidden}
            <button className={btn}>Retry</button>
          </form>
        )}
        {(status === "approved" || status === "failed" || status === "rejected") && (
          <form action={backToDraft}>
            {hidden}
            <button className={btnSecondary}>Back to draft</button>
          </form>
        )}
        {(status === "approved" || status === "failed") && (
          <form action={rejectPost}>
            {hidden}
            <button className={btnSecondary}>Reject</button>
          </form>
        )}
        {status === "rejected" && (
          <form action={deletePost}>
            {hidden}
            <button className={btnDanger}>Delete</button>
          </form>
        )}
      </div>
      {meta}
    </Card>
  );
}
