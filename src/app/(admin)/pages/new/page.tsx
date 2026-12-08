import NextLink from "next/link";
import { connection } from "next/server";
import { all } from "@/lib/db";
import { claudeConfigured } from "@/lib/claude";
import type { Link } from "@/lib/types";
import { Card, Flash, PageHeader, btn, btnSecondary, hint, input, label } from "@/components/ui";
import { createDraftWithClaudeAction, createPageAction } from "../actions";

export const metadata = { title: "New landing page" };

export default async function NewPage({ searchParams }: PageProps<"/pages/new">) {
  await connection();
  const sp = await searchParams;
  const links = all<Link>("SELECT * FROM links WHERE archived = 0 ORDER BY created_at DESC");
  const hasClaude = claudeConfigured();
  const presetLink = typeof sp.link === "string" ? sp.link : "";

  const linkSelect = (id: string) => (
    <select id={id} name="link_id" className={input} defaultValue={presetLink}>
      <option value="">— No link —</option>
      {links.map((l) => (
        <option key={l.id} value={l.id}>
          {l.title}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <PageHeader
        title="New landing page"
        actions={
          <NextLink href="/pages" className={btnSecondary}>
            Back
          </NextLink>
        }
      />
      <Flash ok={sp.ok} error={sp.error} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Draft with Claude">
          {!hasClaude ? (
            <p className="text-sm text-stone-600">
              Add <code className="font-mono">ANTHROPIC_API_KEY=...</code> to <code className="font-mono">.env.local</code>{" "}
              (or run <code className="font-mono">ant auth login</code>) and restart the app to have Claude write a first
              draft. You can still write the page yourself.
            </p>
          ) : (
            <form action={createDraftWithClaudeAction} className="space-y-3">
              <div>
                <label className={label} htmlFor="c_link">
                  Link
                </label>
                {linkSelect("c_link")}
              </div>
              <div>
                <label className={label} htmlFor="c_topic">
                  Topic
                </label>
                <input id="c_topic" name="topic" className={input} placeholder="Leave empty to use the link's topic" />
                <p className={hint}>
                  Claude writes a 400–800 word practical article. It is saved as a draft for you to check before
                  publishing.
                </p>
              </div>
              <button className={btn}>Write draft</button>
            </form>
          )}
        </Card>

        <Card title="Write it yourself">
          <form action={createPageAction} className="space-y-3">
            <div>
              <label className={label} htmlFor="title">
                Title
              </label>
              <input id="title" name="title" required className={input} />
            </div>
            <div>
              <label className={label} htmlFor="m_link">
                Link
              </label>
              {linkSelect("m_link")}
            </div>
            <div>
              <label className={label} htmlFor="summary">
                Summary
              </label>
              <input id="summary" name="summary" className={input} />
            </div>
            <div>
              <label className={label} htmlFor="body">
                Content (markdown)
              </label>
              <textarea id="body" name="body" rows={6} className={`${input} font-mono`} />
            </div>
            <button className={btnSecondary}>Create draft</button>
          </form>
        </Card>
      </div>
    </>
  );
}
