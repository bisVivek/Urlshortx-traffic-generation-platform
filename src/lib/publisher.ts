import "server-only";
import { all, get, run, sqlNow } from "./db";
import { renderPostContent } from "./tracking";
import { fromSql } from "./util";
import type { Channel, ChannelConfig, Post } from "./types";

/**
 * Publishing through official APIs only: Telegram Bot API, Discord webhooks,
 * Facebook Page Graph API. Each channel has pacing (minimum gap between posts
 * and a 24-hour cap) so the app never floods a channel.
 */

export const AUTO_PLATFORMS = ["telegram", "discord", "facebook"] as const;

export const CHANNEL_DEFAULTS: Record<string, { min: number; cap: number }> = {
  telegram: { min: 60, cap: 6 },
  discord: { min: 120, cap: 4 },
  facebook: { min: 180, cap: 3 },
};

const LIMITS: Record<string, number> = { telegram: 4096, discord: 2000, facebook: 5000 };

export function parseConfig(ch: Pick<Channel, "config">): ChannelConfig {
  try {
    return JSON.parse(ch.config || "{}") as ChannelConfig;
  } catch {
    return {};
  }
}

/** Remove anything secret-looking from an error message before it is stored or shown. */
function redact(msg: string, cfg: ChannelConfig): string {
  let out = msg;
  for (const secret of [cfg.botToken, cfg.pageToken, cfg.webhookUrl]) {
    if (secret && secret.length > 4) out = out.split(secret).join("[redacted]");
  }
  out = out.replace(/bot\d+:[A-Za-z0-9_-]{20,}/g, "bot[redacted]");
  out = out.replace(/access_token=[^&\s"]+/g, "access_token=[redacted]");
  out = out.replace(/discord(app)?\.com\/api\/webhooks\/[^\s"]+/g, "discord.com/api/webhooks/[redacted]");
  return out.slice(0, 500);
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1) + "…";
}

type SendResult = { externalId: string };

async function sendTelegram(cfg: ChannelConfig, text: string): Promise<SendResult> {
  if (!cfg.botToken || !cfg.chatId) throw new Error("Telegram channel needs a bot token and chat id.");
  const res = await fetch(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: cfg.chatId, text: truncate(text, LIMITS.telegram) }),
    signal: AbortSignal.timeout(20000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    description?: string;
    result?: { message_id?: number };
    parameters?: { retry_after?: number };
  };
  if (!res.ok || !data.ok) {
    const retry = data.parameters?.retry_after ? ` (retry after ${data.parameters.retry_after}s)` : "";
    throw new Error(`Telegram: ${data.description || `HTTP ${res.status}`}${retry}`);
  }
  return { externalId: String(data.result?.message_id ?? "") };
}

async function sendDiscord(cfg: ChannelConfig, text: string): Promise<SendResult> {
  if (!cfg.webhookUrl) throw new Error("Discord channel needs a webhook URL.");
  const url = new URL(cfg.webhookUrl);
  url.searchParams.set("wait", "true");
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: truncate(text, LIMITS.discord), allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(20000),
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string; retry_after?: number };
  if (!res.ok) {
    const retry = data.retry_after ? ` (retry after ${data.retry_after}s)` : "";
    throw new Error(`Discord: ${data.message || `HTTP ${res.status}`}${retry}`);
  }
  return { externalId: String(data.id ?? "") };
}

async function sendFacebook(cfg: ChannelConfig, text: string): Promise<SendResult> {
  if (!cfg.pageId || !cfg.pageToken) throw new Error("Facebook channel needs a Page id and Page access token.");
  const version = (cfg.graphVersion || "v23.0").replace(/[^v0-9.]/g, "") || "v23.0";
  const body = new URLSearchParams({ message: truncate(text, LIMITS.facebook), access_token: cfg.pageToken });
  const res = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(cfg.pageId)}/feed`, {
    method: "POST",
    body,
    signal: AbortSignal.timeout(20000),
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string; code?: number } };
  if (!res.ok || data.error) {
    throw new Error(`Facebook: ${data.error?.message || `HTTP ${res.status}`}${data.error?.code ? ` (code ${data.error.code})` : ""}`);
  }
  return { externalId: String(data.id ?? "") };
}

async function send(channel: Channel, text: string): Promise<SendResult> {
  const cfg = parseConfig(channel);
  try {
    switch (channel.platform) {
      case "telegram":
        return await sendTelegram(cfg, text);
      case "discord":
        return await sendDiscord(cfg, text);
      case "facebook":
        return await sendFacebook(cfg, text);
      default:
        throw new Error(`Unsupported platform: ${channel.platform}`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(redact(msg, cfg));
  }
}

// ---------- pacing ----------

export type Pacing = { ok: true } | { ok: false; reason: string; nextAt: Date | null };

export function channelPacing(channel: Channel, now = new Date()): Pacing {
  const last = get<{ published_at: string }>(
    "SELECT published_at FROM posts WHERE channel_id = ? AND status = 'published' AND published_at IS NOT NULL ORDER BY published_at DESC LIMIT 1",
    channel.id,
  );
  const lastAt = fromSql(last?.published_at);
  if (lastAt && channel.min_interval_minutes > 0) {
    const next = new Date(lastAt.getTime() + channel.min_interval_minutes * 60_000);
    if (next > now) {
      return { ok: false, reason: `Waiting ${channel.min_interval_minutes} min between posts on "${channel.name}".`, nextAt: next };
    }
  }
  const dayAgo = sqlNow(new Date(now.getTime() - 24 * 3600_000));
  const recent = all<{ published_at: string }>(
    "SELECT published_at FROM posts WHERE channel_id = ? AND status = 'published' AND published_at >= ? ORDER BY published_at ASC",
    channel.id,
    dayAgo,
  );
  if (channel.daily_cap > 0 && recent.length >= channel.daily_cap) {
    const oldest = fromSql(recent[0]?.published_at);
    const next = oldest ? new Date(oldest.getTime() + 24 * 3600_000) : null;
    return { ok: false, reason: `Daily cap of ${channel.daily_cap} posts reached on "${channel.name}".`, nextAt: next };
  }
  return { ok: true };
}

/** Earliest time an approved post could go out (schedule and pacing combined). */
export function nextEligibleAt(post: Post, channel: Channel | undefined, now = new Date()): Date | null {
  if (!channel) return null;
  const scheduled = fromSql(post.scheduled_at);
  const pacing = channelPacing(channel, now);
  const candidates = [now];
  if (scheduled) candidates.push(scheduled);
  if (!pacing.ok && pacing.nextAt) candidates.push(pacing.nextAt);
  return new Date(Math.max(...candidates.map((d) => d.getTime())));
}

// ---------- publishing ----------

async function publishPost(post: Post, channel: Channel): Promise<{ ok: boolean; error?: string }> {
  // Claim the post so a concurrent run can't send it twice.
  const claim = run("UPDATE posts SET status = 'publishing' WHERE id = ? AND status = 'approved'", post.id);
  if (claim.changes === 0) return { ok: false, error: "Post is no longer approved." };
  try {
    const text = renderPostContent(post);
    const res = await send(channel, text);
    run(
      "UPDATE posts SET status = 'published', published_at = ?, external_id = ?, error = NULL WHERE id = ?",
      sqlNow(),
      res.externalId,
      post.id,
    );
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    run("UPDATE posts SET status = 'failed', error = ? WHERE id = ?", msg, post.id);
    return { ok: false, error: msg };
  }
}

declare global {
  var __shotexQueueRunning: boolean | undefined;
}

export type QueueResult = { published: number; failed: number; waiting: number; skipped?: string };

/** Publish due, approved posts: at most one per channel per run, pacing respected. */
export async function processQueue(): Promise<QueueResult> {
  if (globalThis.__shotexQueueRunning) return { published: 0, failed: 0, waiting: 0, skipped: "A queue run is already in progress." };
  globalThis.__shotexQueueRunning = true;
  const result: QueueResult = { published: 0, failed: 0, waiting: 0 };
  try {
    const now = sqlNow();
    const due = all<Post>(
      `SELECT p.* FROM posts p JOIN channels c ON c.id = p.channel_id
       WHERE p.status = 'approved' AND c.enabled = 1 AND (p.scheduled_at IS NULL OR p.scheduled_at <= ?)
       ORDER BY COALESCE(p.scheduled_at, p.created_at) ASC, p.id ASC`,
      now,
    );
    const handled = new Set<number>();
    for (const post of due) {
      if (post.channel_id == null || handled.has(post.channel_id)) {
        result.waiting++;
        continue;
      }
      const channel = get<Channel>("SELECT * FROM channels WHERE id = ?", post.channel_id);
      if (!channel) continue;
      handled.add(channel.id);
      if (channel.platform !== post.platform) {
        run("UPDATE posts SET status = 'failed', error = ? WHERE id = ?", "Channel platform doesn't match the post's platform.", post.id);
        result.failed++;
        continue;
      }
      if (!channelPacing(channel).ok) {
        result.waiting++;
        continue;
      }
      const r = await publishPost(post, channel);
      if (r.ok) result.published++;
      else result.failed++;
    }
  } finally {
    globalThis.__shotexQueueRunning = false;
  }
  return result;
}

/** Publish one approved post now, ignoring its schedule but not channel pacing. */
export async function publishNow(postId: number): Promise<{ ok: boolean; message: string }> {
  const post = get<Post>("SELECT * FROM posts WHERE id = ?", postId);
  if (!post) return { ok: false, message: "Post not found." };
  if (post.status !== "approved") return { ok: false, message: "Only approved posts can be published." };
  if (post.channel_id == null) return { ok: false, message: "Pick a channel for this post first." };
  const channel = get<Channel>("SELECT * FROM channels WHERE id = ?", post.channel_id);
  if (!channel) return { ok: false, message: "The channel for this post no longer exists." };
  if (!channel.enabled) return { ok: false, message: `Channel "${channel.name}" is turned off.` };
  if (channel.platform !== post.platform) return { ok: false, message: "Channel platform doesn't match the post's platform." };
  const pacing = channelPacing(channel);
  if (!pacing.ok) {
    const when = pacing.nextAt ? ` Next slot: ${pacing.nextAt.toLocaleString()}.` : "";
    return { ok: false, message: `${pacing.reason}${when}` };
  }
  const r = await publishPost(post, channel);
  return r.ok ? { ok: true, message: `Published to ${channel.name}.` } : { ok: false, message: r.error || "Publishing failed." };
}

/** Send a short test message to a channel (not counted as a post). */
export async function testChannel(channelId: number): Promise<{ ok: boolean; message: string }> {
  const channel = get<Channel>("SELECT * FROM channels WHERE id = ?", channelId);
  if (!channel) return { ok: false, message: "Channel not found." };
  try {
    await send(channel, `Test message from Shotex (${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC). You can delete this.`);
    return { ok: true, message: `Test message sent to ${channel.name}.` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

/** Posts stuck in 'publishing' (server stopped mid-send) are marked failed, since they may have gone out. */
export function recoverStuckPosts() {
  run("UPDATE posts SET status = 'failed', error = 'Interrupted while publishing; check the channel before retrying.' WHERE status = 'publishing'");
}

/** Plain-language status for an approved auto-post. */
export function describeNextSlot(post: Post, channel: Channel | undefined): string {
  if (!channel) return "No channel selected.";
  if (!channel.enabled) return `Channel "${channel.name}" is off, so this post is on hold.`;
  const now = new Date();
  const next = nextEligibleAt(post, channel, now);
  if (!next || next.getTime() <= now.getTime() + 60_000) return "Goes out within a minute.";
  return `Next possible time: ${next.toLocaleString()}.`;
}
