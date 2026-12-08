"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { get, run, sqlNow } from "@/lib/db";
import { AUTO_PLATFORMS, processQueue, publishNow } from "@/lib/publisher";
import { int, str } from "@/lib/util";
import type { Channel, Post } from "@/lib/types";

const TABS = ["draft", "approved", "published", "failed", "rejected"];

function back(formData: FormData, params: Record<string, string>): never {
  const tab = str(formData.get("tab"));
  const q = new URLSearchParams(params);
  if (TABS.includes(tab)) q.set("status", tab);
  revalidatePath("/queue");
  redirect(`/queue?${q}`);
}

function loadPost(formData: FormData): Post {
  const post = get<Post>("SELECT * FROM posts WHERE id = ?", int(formData.get("id")));
  if (!post) back(formData, { error: "Post not found." });
  return post;
}

/** datetime-local value + browser UTC offset (minutes, as from getTimezoneOffset) -> SQLite UTC. */
function parseSchedule(formData: FormData): string | null | "invalid" {
  const raw = str(formData.get("scheduled_at"));
  if (!raw) return null;
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return "invalid";
  const offset = int(formData.get("scheduled_at_tz"), 0);
  const utcMs = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + offset * 60_000;
  if (!Number.isFinite(utcMs)) return "invalid";
  return sqlNow(new Date(utcMs));
}

function isAuto(platform: string) {
  return (AUTO_PLATFORMS as readonly string[]).includes(platform);
}

/** Save edits to a draft. Returns the error message, or null when saved. */
function saveDraft(formData: FormData, post: Post): string | null {
  const content = str(formData.get("content"));
  if (!content) return "Post text can't be empty.";
  const title = str(formData.get("title"));
  const community = str(formData.get("community"));
  const schedule = parseSchedule(formData);
  if (schedule === "invalid") return "That schedule time isn't valid.";

  let channelId: number | null = null;
  if (isAuto(post.platform)) {
    const cid = int(formData.get("channel_id"));
    if (cid) {
      const ch = get<Channel>("SELECT * FROM channels WHERE id = ?", cid);
      if (!ch || ch.platform !== post.platform) return "Pick a channel for the same platform as the post.";
      channelId = ch.id;
    }
  }
  run(
    "UPDATE posts SET content = ?, title = ?, community = ?, channel_id = ?, scheduled_at = ? WHERE id = ?",
    content,
    title,
    community,
    channelId,
    schedule,
    post.id,
  );
  return null;
}

export async function savePost(formData: FormData) {
  const post = loadPost(formData);
  if (post.status !== "draft") back(formData, { error: "Only drafts can be edited." });
  const err = saveDraft(formData, post);
  back(formData, err ? { error: err } : { ok: "Draft saved." });
}

export async function approvePost(formData: FormData) {
  const post = loadPost(formData);
  if (post.status !== "draft") back(formData, { error: "Only drafts can be approved." });
  const err = saveDraft(formData, post);
  if (err) back(formData, { error: err });
  const fresh = get<Post>("SELECT * FROM posts WHERE id = ?", post.id)!;
  if (isAuto(fresh.platform) && !fresh.channel_id) {
    back(formData, { error: "Pick a channel before approving, or add one on the Channels page." });
  }
  run("UPDATE posts SET status = 'approved', error = NULL WHERE id = ?", post.id);
  back(formData, {
    ok: isAuto(fresh.platform)
      ? "Approved. It will go out at the next free slot for its channel."
      : "Approved. Post it yourself with the Open button, then mark it as posted.",
  });
}

export async function rejectPost(formData: FormData) {
  const post = loadPost(formData);
  run("UPDATE posts SET status = 'rejected' WHERE id = ? AND status IN ('draft', 'approved', 'failed')", post.id);
  back(formData, { ok: "Post rejected." });
}

export async function backToDraft(formData: FormData) {
  const post = loadPost(formData);
  run("UPDATE posts SET status = 'draft', error = NULL WHERE id = ? AND status IN ('approved', 'failed', 'rejected')", post.id);
  back(formData, { ok: "Moved back to drafts." });
}

export async function retryPost(formData: FormData) {
  const post = loadPost(formData);
  if (post.status !== "failed") back(formData, { error: "Only failed posts can be retried." });
  if (isAuto(post.platform) && !post.channel_id) back(formData, { error: "This post has no channel. Move it back to drafts and pick one." });
  run("UPDATE posts SET status = 'approved', error = NULL WHERE id = ?", post.id);
  back(formData, { ok: "Queued again." });
}

export async function publishNowAction(formData: FormData) {
  const post = loadPost(formData);
  const r = await publishNow(post.id);
  back(formData, r.ok ? { ok: r.message } : { error: r.message });
}

export async function markPosted(formData: FormData) {
  const post = loadPost(formData);
  if (isAuto(post.platform) && post.channel_id) {
    back(formData, { error: "This post goes out through its channel. Use Publish now instead." });
  }
  run(
    "UPDATE posts SET status = 'published', published_at = ?, error = NULL WHERE id = ? AND status IN ('draft', 'approved', 'failed')",
    sqlNow(),
    post.id,
  );
  back(formData, { ok: "Marked as posted." });
}

export async function deletePost(formData: FormData) {
  const post = loadPost(formData);
  if (post.status !== "rejected" && post.status !== "draft") back(formData, { error: "Only drafts and rejected posts can be deleted." });
  run("DELETE FROM posts WHERE id = ?", post.id);
  back(formData, { ok: "Post deleted." });
}

export async function runQueue(formData: FormData) {
  const r = await processQueue();
  if (r.skipped) back(formData, { error: r.skipped });
  back(formData, {
    ok: `Queue run finished: ${r.published} published, ${r.failed} failed, ${r.waiting} waiting for their slot or schedule.`,
  });
}
