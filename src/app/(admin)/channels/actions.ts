"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { get, run } from "@/lib/db";
import { CHANNEL_DEFAULTS, parseConfig, testChannel } from "@/lib/publisher";
import { int, isHttpUrl, str } from "@/lib/util";
import type { Channel, ChannelConfig } from "@/lib/types";

function back(params: Record<string, string>): never {
  revalidatePath("/channels");
  redirect(`/channels?${new URLSearchParams(params)}`);
}

function clampPacing(min: number, cap: number) {
  return { min: Math.max(0, Math.min(min, 7 * 24 * 60)), cap: Math.max(0, Math.min(cap, 100)) };
}

export async function addChannel(formData: FormData) {
  const platform = str(formData.get("platform"));
  const name = str(formData.get("name"));
  if (!["telegram", "discord", "facebook"].includes(platform)) back({ error: "Pick a platform." });
  if (!name) back({ error: "Give the channel a name." });

  const config: ChannelConfig = {};
  if (platform === "telegram") {
    config.botToken = str(formData.get("botToken"));
    config.chatId = str(formData.get("chatId"));
    if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(config.botToken)) back({ error: "That doesn't look like a Telegram bot token (it should look like 123456:ABC…)." });
    if (!/^(@[A-Za-z0-9_]{4,}|-?\d+)$/.test(config.chatId)) back({ error: "Chat id should be @yourchannel or a number like -100123…" });
  } else if (platform === "discord") {
    config.webhookUrl = str(formData.get("webhookUrl"));
    if (!isHttpUrl(config.webhookUrl) || !/^https:\/\/(canary\.|ptb\.)?discord(app)?\.com\/api\/webhooks\//.test(config.webhookUrl)) {
      back({ error: "Paste a Discord webhook URL (https://discord.com/api/webhooks/…)." });
    }
  } else {
    config.pageId = str(formData.get("pageId"));
    config.pageToken = str(formData.get("pageToken"));
    config.graphVersion = str(formData.get("graphVersion")) || "v23.0";
    if (!/^\d+$/.test(config.pageId)) back({ error: "Facebook Page id should be a number." });
    if (config.pageToken.length < 20) back({ error: "Paste the Page access token." });
    if (!/^v\d+\.\d+$/.test(config.graphVersion)) back({ error: "Graph API version should look like v23.0." });
  }

  const d = CHANNEL_DEFAULTS[platform];
  const { min, cap } = clampPacing(int(formData.get("min_interval_minutes"), d.min), int(formData.get("daily_cap"), d.cap));
  run(
    "INSERT INTO channels (platform, name, config, min_interval_minutes, daily_cap, enabled) VALUES (?, ?, ?, ?, ?, 1)",
    platform,
    name,
    JSON.stringify(config),
    min,
    cap,
  );
  back({ ok: `Added ${name}. Use "Send test" to check it works.` });
}

export async function updateChannel(formData: FormData) {
  const id = int(formData.get("id"));
  const ch = get<Channel>("SELECT * FROM channels WHERE id = ?", id);
  if (!ch) back({ error: "Channel not found." });
  const name = str(formData.get("name")) || ch.name;
  const { min, cap } = clampPacing(int(formData.get("min_interval_minutes"), ch.min_interval_minutes), int(formData.get("daily_cap"), ch.daily_cap));
  const enabled = formData.get("enabled") === "on" ? 1 : 0;

  // Secrets are only replaced when a new value is typed in.
  const cfg = parseConfig(ch);
  const newSecret = str(formData.get("secret"));
  if (newSecret) {
    if (ch.platform === "telegram") cfg.botToken = newSecret;
    else if (ch.platform === "discord") cfg.webhookUrl = newSecret;
    else cfg.pageToken = newSecret;
  }
  const chatId = str(formData.get("chatId"));
  if (ch.platform === "telegram" && chatId) cfg.chatId = chatId;
  const gv = str(formData.get("graphVersion"));
  if (ch.platform === "facebook" && /^v\d+\.\d+$/.test(gv)) cfg.graphVersion = gv;

  run(
    "UPDATE channels SET name = ?, min_interval_minutes = ?, daily_cap = ?, enabled = ?, config = ? WHERE id = ?",
    name,
    min,
    cap,
    enabled,
    JSON.stringify(cfg),
    id,
  );
  back({ ok: `Saved ${name}.` });
}

export async function deleteChannel(formData: FormData) {
  const id = int(formData.get("id"));
  // Approved posts that pointed at this channel go back to draft so they don't sit in the queue forever.
  run("UPDATE posts SET status = 'draft' WHERE channel_id = ? AND status = 'approved'", id);
  run("DELETE FROM channels WHERE id = ?", id);
  back({ ok: "Channel deleted." });
}

export async function sendTest(formData: FormData) {
  const r = await testChannel(int(formData.get("id")));
  back(r.ok ? { ok: r.message } : { error: r.message });
}
