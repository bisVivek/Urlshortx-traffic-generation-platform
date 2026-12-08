import { connection } from "next/server";
import { all } from "@/lib/db";
import { CHANNEL_DEFAULTS, channelPacing, parseConfig } from "@/lib/publisher";
import { fmtDateTime } from "@/lib/util";
import type { Channel } from "@/lib/types";
import { Badge, Card, Empty, Flash, PageHeader, btn, btnDanger, btnSecondary, hint, input, label } from "@/components/ui";
import { addChannel, deleteChannel, sendTest, updateChannel } from "./actions";

export const metadata = { title: "Channels" };

function mask(s: string | undefined): string {
  if (!s) return "not set";
  return `••••${s.slice(-4)}`;
}

const PLATFORM_LABEL: Record<string, string> = { telegram: "Telegram", discord: "Discord", facebook: "Facebook Page" };

export default async function ChannelsPage({ searchParams }: PageProps<"/channels">) {
  await connection();
  const sp = await searchParams;
  const channels = all<Channel & { published_24h: number; last_published: string | null }>(
    `SELECT c.*,
       (SELECT COUNT(*) FROM posts p WHERE p.channel_id = c.id AND p.status = 'published' AND p.published_at >= datetime('now', '-1 day')) AS published_24h,
       (SELECT MAX(published_at) FROM posts p WHERE p.channel_id = c.id AND p.status = 'published') AS last_published
     FROM channels c ORDER BY c.created_at ASC`,
  );

  return (
    <div>
      <PageHeader
        title="Channels"
        description="Places the app can post to for you, using each platform's official API. Every post still needs your approval in the queue, and each channel has a minimum gap between posts and a daily limit."
      />
      <Flash ok={sp.ok} error={sp.error} />

      <div className="space-y-4">
        {channels.length === 0 && <Empty>No channels yet. Add your Telegram channel, Discord server webhook or Facebook Page below.</Empty>}
        {channels.map((ch) => {
          const cfg = parseConfig(ch);
          const pacing = channelPacing(ch);
          return (
            <Card
              key={ch.id}
              title={
                <span className="flex items-center gap-2">
                  {ch.name}
                  <Badge tone="teal">{PLATFORM_LABEL[ch.platform] ?? ch.platform}</Badge>
                  {ch.enabled ? <Badge tone="green">On</Badge> : <Badge>Off</Badge>}
                </span>
              }
              actions={
                <div className="flex gap-2">
                  <form action={sendTest}>
                    <input type="hidden" name="id" value={ch.id} />
                    <button className={btnSecondary}>Send test</button>
                  </form>
                  <form action={deleteChannel}>
                    <input type="hidden" name="id" value={ch.id} />
                    <button className={btnDanger}>Delete</button>
                  </form>
                </div>
              }
            >
              <div className="mb-3 grid gap-x-6 gap-y-1 text-sm text-stone-600 sm:grid-cols-3">
                {ch.platform === "telegram" && (
                  <>
                    <div>Chat: <span className="font-mono text-stone-800">{cfg.chatId || "not set"}</span></div>
                    <div>Bot token: <span className="font-mono text-stone-800">{mask(cfg.botToken)}</span></div>
                  </>
                )}
                {ch.platform === "discord" && <div>Webhook: <span className="font-mono text-stone-800">{mask(cfg.webhookUrl)}</span></div>}
                {ch.platform === "facebook" && (
                  <>
                    <div>Page id: <span className="font-mono text-stone-800">{cfg.pageId || "not set"}</span></div>
                    <div>Token: <span className="font-mono text-stone-800">{mask(cfg.pageToken)}</span></div>
                    <div>Graph API: <span className="font-mono text-stone-800">{cfg.graphVersion || "v23.0"}</span></div>
                  </>
                )}
                <div>Posted in last 24h: <span className="tabular-nums text-stone-800">{ch.published_24h} / {ch.daily_cap}</span></div>
                <div>Last post: <span className="text-stone-800">{fmtDateTime(ch.last_published)}</span></div>
                <div>
                  Next slot:{" "}
                  <span className="text-stone-800">{pacing.ok ? "now" : pacing.nextAt ? pacing.nextAt.toLocaleString() : "—"}</span>
                </div>
              </div>

              <details>
                <summary className="cursor-pointer text-sm font-medium text-teal-700">Edit</summary>
                <form action={updateChannel} className="mt-3 grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="id" value={ch.id} />
                  <div>
                    <label className={label}>Name</label>
                    <input name="name" defaultValue={ch.name} className={input} />
                  </div>
                  {ch.platform === "telegram" && (
                    <div>
                      <label className={label}>Chat id</label>
                      <input name="chatId" defaultValue={cfg.chatId} className={input} />
                    </div>
                  )}
                  {ch.platform === "facebook" && (
                    <div>
                      <label className={label}>Graph API version</label>
                      <input name="graphVersion" defaultValue={cfg.graphVersion || "v23.0"} className={input} />
                    </div>
                  )}
                  <div>
                    <label className={label}>
                      New {ch.platform === "telegram" ? "bot token" : ch.platform === "discord" ? "webhook URL" : "Page access token"}
                    </label>
                    <input name="secret" type="password" autoComplete="off" placeholder="Leave empty to keep the current one" className={input} />
                  </div>
                  <div>
                    <label className={label}>Minutes between posts</label>
                    <input name="min_interval_minutes" type="number" min={0} defaultValue={ch.min_interval_minutes} className={input} />
                  </div>
                  <div>
                    <label className={label}>Max posts per 24 hours</label>
                    <input name="daily_cap" type="number" min={0} defaultValue={ch.daily_cap} className={input} />
                  </div>
                  <label className="flex items-center gap-2 text-sm text-stone-700">
                    <input type="checkbox" name="enabled" defaultChecked={!!ch.enabled} /> Channel is on (the queue posts to it)
                  </label>
                  <div className="sm:col-span-2">
                    <button className={btn}>Save</button>
                  </div>
                </form>
              </details>
            </Card>
          );
        })}
      </div>

      <h2 className="mb-3 mt-8 text-base font-semibold text-stone-900">Add a channel</h2>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Telegram channel">
          <ol className="mb-4 list-decimal space-y-1 pl-4 text-sm text-stone-600">
            <li>In Telegram, message @BotFather, send /newbot and copy the token it gives you.</li>
            <li>Open your channel, go to Administrators, and add the bot with permission to post messages.</li>
            <li>Chat id is your channel&apos;s @username, or its number (starts with -100) for a private channel.</li>
          </ol>
          <form action={addChannel} className="space-y-3">
            <input type="hidden" name="platform" value="telegram" />
            <div>
              <label className={label}>Name</label>
              <input name="name" required placeholder="My Telegram channel" className={input} />
            </div>
            <div>
              <label className={label}>Bot token</label>
              <input name="botToken" type="password" autoComplete="off" required placeholder="123456:ABC…" className={input} />
            </div>
            <div>
              <label className={label}>Chat id</label>
              <input name="chatId" required placeholder="@mychannel" className={input} />
            </div>
            <Pacing platform="telegram" />
            <button className={btn}>Add Telegram channel</button>
          </form>
        </Card>

        <Card title="Discord server">
          <ol className="mb-4 list-decimal space-y-1 pl-4 text-sm text-stone-600">
            <li>Only for a server you own or manage.</li>
            <li>Open the channel&apos;s settings, then Integrations, then Webhooks, and create a webhook.</li>
            <li>Copy the webhook URL and paste it here.</li>
          </ol>
          <form action={addChannel} className="space-y-3">
            <input type="hidden" name="platform" value="discord" />
            <div>
              <label className={label}>Name</label>
              <input name="name" required placeholder="#announcements" className={input} />
            </div>
            <div>
              <label className={label}>Webhook URL</label>
              <input name="webhookUrl" type="password" autoComplete="off" required placeholder="https://discord.com/api/webhooks/…" className={input} />
            </div>
            <Pacing platform="discord" />
            <button className={btn}>Add Discord webhook</button>
          </form>
        </Card>

        <Card title="Facebook Page">
          <ol className="mb-4 list-decimal space-y-1 pl-4 text-sm text-stone-600">
            <li>Create an app at developers.facebook.com and connect the Page you manage.</li>
            <li>In the Graph API Explorer, get a Page access token with pages_manage_posts and pages_read_engagement.</li>
            <li>The Page id is shown in your Page&apos;s About section. Personal profiles can&apos;t be posted to.</li>
          </ol>
          <form action={addChannel} className="space-y-3">
            <input type="hidden" name="platform" value="facebook" />
            <div>
              <label className={label}>Name</label>
              <input name="name" required placeholder="My Page" className={input} />
            </div>
            <div>
              <label className={label}>Page id</label>
              <input name="pageId" required inputMode="numeric" className={input} />
            </div>
            <div>
              <label className={label}>Page access token</label>
              <input name="pageToken" type="password" autoComplete="off" required className={input} />
              <p className={hint}>Use a long-lived token, or it stops working after about an hour.</p>
            </div>
            <div>
              <label className={label}>Graph API version</label>
              <input name="graphVersion" defaultValue="v23.0" className={input} />
            </div>
            <Pacing platform="facebook" />
            <button className={btn}>Add Facebook Page</button>
          </form>
        </Card>
      </div>
      <p className="mt-4 text-xs text-stone-500">
        Tokens are stored in the local database file (data/shotex.db) on this computer. Reddit and X are not auto-posted: the queue gives you the text and a button to post it yourself.
      </p>
    </div>
  );
}

function Pacing({ platform }: { platform: string }) {
  const d = CHANNEL_DEFAULTS[platform];
  return (
    <div className="grid grid-cols-2 gap-2">
      <div>
        <label className={label}>Min. gap (min)</label>
        <input name="min_interval_minutes" type="number" min={0} defaultValue={d.min} className={input} />
      </div>
      <div>
        <label className={label}>Max per day</label>
        <input name="daily_cap" type="number" min={0} defaultValue={d.cap} className={input} />
      </div>
    </div>
  );
}
