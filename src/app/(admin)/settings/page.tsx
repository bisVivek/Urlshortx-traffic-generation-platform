import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Badge, Card, Flash, PageHeader, btn, hint, input, label } from "@/components/ui";
import { adminPassword } from "@/lib/auth";
import { CLAUDE_MODEL, claudeConfigured } from "@/lib/claude";
import { getSetting, setSetting } from "@/lib/db";
import { publicBaseUrl } from "@/lib/tracking";
import { isHttpUrl, str } from "@/lib/util";

async function saveBaseUrl(formData: FormData) {
  "use server";
  const url = str(formData.get("public_base_url")).replace(/\/+$/, "");
  if (url && !isHttpUrl(url)) redirect(`/settings?error=${encodeURIComponent("Address must start with https://")}`);
  setSetting("public_base_url", url);
  redirect(`/settings?ok=${encodeURIComponent(url ? "Public address saved." : "Public address cleared.")}`);
}

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  await connection();
  const sp = await searchParams;
  const envBase = process.env.PUBLIC_BASE_URL?.trim();
  const base = publicBaseUrl();
  const claude = claudeConfigured();
  const pw = Boolean(adminPassword());
  const scheduler = !process.env.SHOTEX_DISABLE_SCHEDULER;

  return (
    <>
      <PageHeader title="Settings" />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Public address" actions={base ? <Badge tone="green">Tracking on</Badge> : <Badge tone="amber">Tracking off</Badge>}>
          <p className="mb-3 text-sm text-stone-600">
            Visitors must be able to reach this app for click tracking and landing pages to work. Run it on a server, or expose your
            computer with a tunnel, then put the address here.
          </p>
          {envBase ? (
            <p className="text-sm">
              Set by <code>PUBLIC_BASE_URL</code>: <code>{envBase}</code>
            </p>
          ) : (
            <form action={saveBaseUrl} className="space-y-2">
              <label className={label}>Address</label>
              <input name="public_base_url" defaultValue={getSetting("public_base_url") || ""} className={input} placeholder="https://links.yourdomain.com" />
              <p className={hint}>Leave empty to share raw urlshortx links (no per-post tracking).</p>
              <button className={btn}>Save</button>
            </form>
          )}
          <details className="mt-4 text-sm text-stone-600">
            <summary className="cursor-pointer font-medium text-stone-800">Quick option: Cloudflare Tunnel (free)</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>
                Install <code>cloudflared</code> (winget install Cloudflare.cloudflared).
              </li>
              <li>
                Run <code>cloudflared tunnel --url http://localhost:3000</code>.
              </li>
              <li>Copy the https://…trycloudflare.com address it prints and save it above.</li>
              <li>Set ADMIN_PASSWORD first: the tunnel makes the app reachable from the internet.</li>
            </ol>
            <p className="mt-2">Quick tunnels get a new address each time. For a permanent one, use a named tunnel with your own domain or a small VPS.</p>
          </details>
        </Card>

        <Card title="Claude" actions={claude ? <Badge tone="green">Connected</Badge> : <Badge tone="amber">Not connected</Badge>}>
          <p className="text-sm text-stone-600">Writes posts, finds communities and drafts landing pages. Without it the app uses templates.</p>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-stone-600">
            <li>
              Create an API key at <span className="font-medium">platform.claude.com</span> (or run <code>ant auth login</code> and set{" "}
              <code>SHOTEX_USE_ANT_PROFILE=1</code>).
            </li>
            <li>
              Put <code>ANTHROPIC_API_KEY=…</code> in <code>.env.local</code> in the project folder.
            </li>
            <li>Restart the app.</li>
          </ol>
          <p className="mt-3 text-xs text-stone-500">
            Model: <code>{CLAUDE_MODEL}</code> (change with <code>CLAUDE_MODEL</code>). Refusal fallback is on.
          </p>
        </Card>

        <Card title="Admin login" actions={pw ? <Badge tone="green">Password set</Badge> : <Badge tone="amber">Local only</Badge>}>
          <p className="text-sm text-stone-600">
            {pw
              ? "Admin pages need the password from ADMIN_PASSWORD. Tracked links and landing pages stay public."
              : "No ADMIN_PASSWORD set, so admin pages only open from this computer. Set one in .env.local before exposing the app."}
          </p>
        </Card>

        <Card title="Auto-publisher" actions={scheduler ? <Badge tone="green">Running</Badge> : <Badge>Off</Badge>}>
          <p className="text-sm text-stone-600">
            Checks the queue every minute and publishes approved posts while the app is running, keeping each channel’s spacing and daily
            limit. Set <code>SHOTEX_DISABLE_SCHEDULER=1</code> to turn it off.
          </p>
        </Card>
      </div>
    </>
  );
}
