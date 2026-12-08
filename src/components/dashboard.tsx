"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardStats } from "@/lib/stats";

/**
 * Live dashboard. Polls /api/stats every 10 seconds.
 * Colors: categorical slots in a fixed order, keyed by source name (never by rank),
 * so a source keeps its color when the filter changes.
 */
const SOURCE_COLORS: Record<string, string> = {
  telegram: "#257de0",
  reddit: "#f47230",
  page: "#00b894",
  x: "#f2a600",
  discord: "#ee7fac",
  whatsapp: "#008a17",
  facebook: "#6a4ce2",
  pinterest: "#ec4647",
  direct: "#a8a29e",
  other: "#d6d3d1",
};
const SOURCE_LABELS: Record<string, string> = {
  telegram: "Telegram",
  reddit: "Reddit",
  page: "Landing pages",
  x: "X",
  discord: "Discord",
  whatsapp: "WhatsApp",
  facebook: "Facebook",
  pinterest: "Pinterest",
  direct: "Direct / unknown",
  other: "Other",
};
const label = (s: string) => SOURCE_LABELS[s] || s;
const INK = "#57534e";
const GRID = "#e7e5e4";
const nf = new Intl.NumberFormat();
const shortDate = (d: string) => {
  const [, m, day] = d.split("-");
  return `${parseInt(day, 10)}/${parseInt(m, 10)}`;
};

type LinkOpt = { id: number; title: string };

export function Dashboard({ initial, links }: { initial: DashboardStats; links: LinkOpt[] }) {
  const [stats, setStats] = useState(initial);
  const [days, setDays] = useState(initial.days);
  const [linkId, setLinkId] = useState<number | null>(initial.linkId);
  const [live, setLive] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const qs = new URLSearchParams({ days: String(days) });
        if (linkId) qs.set("link", String(linkId));
        const res = await fetch(`/api/stats?${qs}`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as DashboardStats;
        if (!cancelled) {
          setStats(data);
          setError(false);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    };
    load();
    if (!live) return () => void (cancelled = true);
    const id = setInterval(load, 10_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [days, linkId, live]);

  const t = stats.totals;
  const ctr = t.pageViews ? `${(((stats.bySource.find((s) => s.source === "page")?.clicks || 0) / t.pageViews) * 100).toFixed(1)}%` : "—";
  const completion = t.clicks && t.shortenerViews ? `${Math.min(100, (t.shortenerViews / t.clicks) * 100).toFixed(0)}%` : "—";

  return (
    <div className="space-y-6">
      {/* Filters: one row above the charts */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border border-stone-300 bg-white p-0.5 text-sm">
          {[1, 7, 14, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded px-2.5 py-1 ${days === d ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100"}`}
            >
              {d === 1 ? "Today" : `${d}d`}
            </button>
          ))}
        </div>
        <select
          value={linkId ?? ""}
          onChange={(e) => setLinkId(e.target.value ? Number(e.target.value) : null)}
          className="rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm"
        >
          <option value="">All links</option>
          {links.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
        <label className="ml-auto flex items-center gap-2 text-sm text-stone-600">
          <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
          Live (updates every 10s)
        </label>
        <span className="text-xs text-stone-400">
          {error ? "Couldn't refresh" : `Updated ${new Date(stats.generatedAt).toLocaleTimeString()}`}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Real clicks" value={nf.format(t.clicks)} sub={`${nf.format(t.unique)} unique visitors`} />
        <Tile label="Last hour" value={nf.format(t.lastHour)} sub={`${nf.format(t.today)} today (UTC)`} />
        <Tile
          label="urlshortx views"
          value={nf.format(t.shortenerViews)}
          sub={t.shortenerViews ? `${completion} of tracked clicks counted` : "Add daily numbers on a link page"}
        />
        <Tile label="Earnings (entered)" value={`$${t.earnings.toFixed(2)}`} sub={`${nf.format(t.postsPublished)} posts published`} />
        <Tile label="Bot / preview hits filtered" value={nf.format(t.bots)} sub="Not counted as clicks" />
        <Tile label="Landing page views" value={nf.format(t.pageViews)} sub={`Click-through ${ctr}`} />
      </div>

      <section className="rounded-lg border border-stone-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-stone-800">Real clicks per day, by source</h2>
        <p className="mb-3 text-xs text-stone-500">Bots and link-preview fetches are excluded. Days are UTC.</p>
        {stats.sources.length === 0 ? (
          <EmptyChart />
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.daily} margin={{ top: 4, right: 8, left: -12, bottom: 0 }} barCategoryGap="20%">
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: INK, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: INK, fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: "#f5f5f4" }}
                  labelFormatter={(d) => String(d)}
                  formatter={(v, name) => [nf.format(Number(v)), label(String(name))]}
                  contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: GRID }}
                />
                <Legend formatter={(v) => <span style={{ color: INK, fontSize: 12 }}>{label(String(v))}</span>} iconType="square" iconSize={10} />
                {stats.sources.map((s, i) => (
                  <Bar
                    key={s}
                    dataKey={s}
                    stackId="a"
                    fill={SOURCE_COLORS[s] || SOURCE_COLORS.other}
                    stroke="#ffffff"
                    strokeWidth={1}
                    radius={i === stats.sources.length - 1 ? [4, 4, 0, 0] : 0}
                    maxBarSize={36}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-stone-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold text-stone-800">Clicks by source</h2>
          {stats.bySource.length === 0 ? (
            <EmptyChart />
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-stone-500">
                  <th className="pb-2 text-left font-medium">Source</th>
                  <th className="w-1/2 pb-2 text-left font-medium"></th>
                  <th className="pb-2 text-right font-medium">Clicks</th>
                  <th className="pb-2 text-right font-medium">Unique</th>
                </tr>
              </thead>
              <tbody>
                {stats.bySource.map((s) => {
                  const max = stats.bySource[0].clicks || 1;
                  return (
                    <tr key={s.source} className="border-t border-stone-100">
                      <td className="py-1.5 text-stone-800">
                        <span
                          className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle"
                          style={{ background: SOURCE_COLORS[s.source] || SOURCE_COLORS.other }}
                        />
                        {label(s.source)}
                      </td>
                      <td className="py-1.5 pr-3">
                        <div className="h-2 rounded-r bg-stone-700" style={{ width: `${(s.clicks / max) * 100}%`, minWidth: 2 }} />
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{nf.format(s.clicks)}</td>
                      <td className="py-1.5 text-right tabular-nums text-stone-500">{nf.format(s.unique)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        <section className="rounded-lg border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-stone-800">Tracked clicks vs urlshortx views</h2>
          <p className="mb-3 text-xs text-stone-500">
            urlshortx views come from the numbers you enter. A big gap means visitors drop off on the shortener page.
          </p>
          {stats.compare.every((c) => !c.tracked && !c.shortener) ? (
            <EmptyChart />
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stats.compare} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: INK, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: INK, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: GRID }} formatter={(v, n) => [nf.format(Number(v)), n === "tracked" ? "Tracked clicks" : "urlshortx views"]} />
                  <Legend formatter={(v) => <span style={{ color: INK, fontSize: 12 }}>{v === "tracked" ? "Tracked clicks" : "urlshortx views"}</span>} iconType="plainline" />
                  <Line type="monotone" dataKey="tracked" stroke="#257de0" strokeWidth={2} dot={false} isAnimationActive={false} activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} />
                  <Line type="monotone" dataKey="shortener" stroke="#f47230" strokeWidth={2} dot={false} isAnimationActive={false} activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-lg border border-stone-200 bg-white p-4 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-stone-800">Links</h2>
          {stats.links.length === 0 ? (
            <p className="text-sm text-stone-500">
              No links yet. <Link href="/links" className="text-teal-700 underline">Add your first link</Link>.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-stone-500">
                    <th className="pb-2 font-medium">Link</th>
                    <th className="pb-2 text-right font-medium">Clicks</th>
                    <th className="pb-2 text-right font-medium">Unique</th>
                    <th className="pb-2 text-right font-medium">24h</th>
                    <th className="pb-2 text-right font-medium">urlshortx</th>
                    <th className="pb-2 text-right font-medium">Earned</th>
                    <th className="pb-2 text-right font-medium">Posts</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.links.map((l) => (
                    <tr key={l.id} className="border-t border-stone-100">
                      <td className="py-1.5">
                        <Link href={`/links/${l.id}`} className="text-stone-900 hover:underline">
                          {l.title}
                        </Link>
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{nf.format(l.clicks)}</td>
                      <td className="py-1.5 text-right tabular-nums">{nf.format(l.unique)}</td>
                      <td className="py-1.5 text-right tabular-nums">{nf.format(l.last24h)}</td>
                      <td className="py-1.5 text-right tabular-nums">{nf.format(l.shortenerViews)}</td>
                      <td className="py-1.5 text-right tabular-nums">${l.earnings.toFixed(2)}</td>
                      <td className="py-1.5 text-right tabular-nums">{l.posts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-stone-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold text-stone-800">Latest visits</h2>
          {stats.recent.length === 0 ? (
            <p className="text-sm text-stone-500">Nothing yet.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {stats.recent.map((r, i) => (
                <li key={i} className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate">
                    <span className="text-stone-800">{r.title}</span>
                    <span className="text-stone-400"> · {label(r.source)}</span>
                    {r.is_bot ? <span className="ml-1 text-xs text-amber-700">bot</span> : !r.is_unique ? <span className="ml-1 text-xs text-stone-400">repeat</span> : null}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-stone-400">
                    {new Date(r.ts.replace(" ", "T") + "Z").toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-4 py-3">
      <div className="text-xs text-stone-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-stone-500">{sub}</div>}
    </div>
  );
}

function EmptyChart() {
  return (
    <div className="flex h-40 items-center justify-center rounded-md border border-dashed border-stone-200 text-sm text-stone-400">
      No clicks in this period yet
    </div>
  );
}
