import Link from "next/link";
import { connection } from "next/server";
import { Dashboard } from "@/components/dashboard";
import { PageHeader } from "@/components/ui";
import { all, get } from "@/lib/db";
import { claudeConfigured } from "@/lib/claude";
import { dashboardStats } from "@/lib/stats";
import { publicBaseUrl } from "@/lib/tracking";

export default async function DashboardPage() {
  await connection();
  const links = all<{ id: number; title: string }>("SELECT id, title FROM links WHERE archived = 0 ORDER BY created_at DESC");
  const stats = dashboardStats(14, null);
  const channels = get<{ n: number }>("SELECT COUNT(*) AS n FROM channels WHERE enabled = 1")!.n;

  const steps = [
    { done: links.length > 0, text: "Add a link", href: "/links" },
    { done: Boolean(publicBaseUrl()), text: "Set your public address so clicks can be tracked", href: "/settings" },
    { done: claudeConfigured(), text: "Connect Claude for writing posts", href: "/settings" },
    { done: channels > 0, text: "Connect a Telegram channel or Discord webhook", href: "/channels" },
  ];
  const todo = steps.filter((s) => !s.done);

  return (
    <>
      <PageHeader title="Dashboard" description="Real visitors only. Bots and link previews are filtered out." />
      {todo.length > 0 && (
        <div className="mb-6 rounded-lg border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-stone-800">Setup</h2>
          <ol className="mt-2 space-y-1 text-sm">
            {steps.map((s) => (
              <li key={s.text} className="flex items-center gap-2">
                <span className={`inline-block h-4 w-4 rounded-full border ${s.done ? "border-emerald-600 bg-emerald-600" : "border-stone-300"}`} />
                {s.done ? (
                  <span className="text-stone-400 line-through">{s.text}</span>
                ) : (
                  <Link href={s.href} className="text-stone-800 hover:underline">
                    {s.text}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
      <Dashboard initial={stats} links={links} />
    </>
  );
}
