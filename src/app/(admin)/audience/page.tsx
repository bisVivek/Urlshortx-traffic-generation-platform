import { connection } from "next/server";
import { all } from "@/lib/db";
import { claudeConfigured } from "@/lib/claude";
import type { Community, Link } from "@/lib/types";
import { Badge, Card, Empty, Flash, Notice, PageHeader, btn, btnDanger, btnLink, btnSecondary, hint, input, label } from "@/components/ui";
import { CopyChips } from "@/components/copy-chips";
import {
  addCommunityAction,
  deleteCommunityAction,
  deleteHashtagsAction,
  findAction,
  toggleVerifiedAction,
  updateRulesAction,
} from "./actions";

export const metadata = { title: "Audience finder" };

const PLATFORM_LABEL: Record<string, string> = {
  reddit: "Reddit",
  telegram: "Telegram",
  discord: "Discord",
  facebook: "Facebook group",
  forum: "Forum",
  other: "Other",
};

function LinksBadge({ v }: { v: string }) {
  if (v === "yes") return <Badge tone="green">Links allowed</Badge>;
  if (v === "restricted") return <Badge tone="amber">Links restricted</Badge>;
  if (v === "no") return <Badge tone="red">No links</Badge>;
  return <Badge>Link rules unknown</Badge>;
}

export default async function AudiencePage({ searchParams }: PageProps<"/audience">) {
  await connection();
  const sp = await searchParams;
  const links = all<Link>("SELECT * FROM links WHERE archived = 0 ORDER BY created_at DESC");
  const communities = all<Community>("SELECT * FROM communities ORDER BY topic COLLATE NOCASE, verified DESC, platform, name");
  const hashtags = all<{ topic: string; platform: string; tag: string }>(
    "SELECT topic, platform, tag FROM hashtags ORDER BY topic COLLATE NOCASE, platform, id",
  );
  const hasClaude = claudeConfigured();

  const topics = Array.from(new Set([...communities.map((c) => c.topic), ...hashtags.map((h) => h.topic)]));
  const focus = typeof sp.topic === "string" ? sp.topic : "";
  if (focus && topics.includes(focus)) topics.sort((a, b) => (a === focus ? -1 : b === focus ? 1 : 0));

  return (
    <>
      <PageHeader
        title="Audience finder"
        description="Find communities and hashtags where people interested in your topic already gather. Suggestions are a starting point; you check every one before posting."
      />
      <Flash ok={sp.ok} error={sp.error} />
      <Notice>
        AI suggestions can be wrong. Open each community and read its rules before posting. Many subreddits ban link
        shorteners, so link to a landing page instead where that applies.
      </Notice>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Find communities">
          {!hasClaude && (
            <p className="mb-3 rounded-md bg-stone-50 px-3 py-2 text-sm text-stone-600">
              Claude isn&apos;t set up yet. Add <code className="font-mono">ANTHROPIC_API_KEY=...</code> to{" "}
              <code className="font-mono">.env.local</code> (or run <code className="font-mono">ant auth login</code>) and
              restart the app. You can still add communities by hand.
            </p>
          )}
          <form action={findAction} className="space-y-3">
            <div>
              <label className={label} htmlFor="link_id">
                Link
              </label>
              <select id="link_id" name="link_id" className={input} defaultValue="">
                <option value="">— None, use the topic below —</option>
                {links.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                    {l.topic ? ` (${l.topic})` : ""}
                  </option>
                ))}
              </select>
              <p className={hint}>Fields left empty below are filled from the link.</p>
            </div>
            <div>
              <label className={label} htmlFor="topic">
                Topic
              </label>
              <input id="topic" name="topic" className={input} placeholder="e.g. free Python courses" />
            </div>
            <div>
              <label className={label} htmlFor="description">
                What you&apos;re sharing
              </label>
              <textarea id="description" name="description" rows={2} className={input} />
            </div>
            <div>
              <label className={label} htmlFor="keywords">
                Keywords
              </label>
              <input id="keywords" name="keywords" className={input} placeholder="comma separated" />
            </div>
            <button className={btn} disabled={!hasClaude}>
              Find communities
            </button>
          </form>
        </Card>

        <Card title="Add a community yourself">
          <form action={addCommunityAction} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="m_topic">
                  Topic
                </label>
                <input id="m_topic" name="topic" className={input} defaultValue={focus} />
              </div>
              <div>
                <label className={label} htmlFor="m_platform">
                  Platform
                </label>
                <select id="m_platform" name="platform" className={input}>
                  {Object.entries(PLATFORM_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="m_name">
                  Name
                </label>
                <input id="m_name" name="name" required className={input} placeholder="r/learnpython" />
              </div>
              <div>
                <label className={label} htmlFor="m_url">
                  URL
                </label>
                <input id="m_url" name="url" className={input} placeholder="https://" />
              </div>
            </div>
            <div>
              <label className={label} htmlFor="m_rules">
                Self-promotion rules
              </label>
              <textarea id="m_rules" name="promo_rules" rows={2} className={input} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="m_links">
                  Links allowed
                </label>
                <select id="m_links" name="links_allowed" className={input} defaultValue="unknown">
                  <option value="yes">Yes</option>
                  <option value="restricted">Restricted</option>
                  <option value="no">No</option>
                  <option value="unknown">Unknown</option>
                </select>
              </div>
              <div>
                <label className={label} htmlFor="m_why">
                  Notes
                </label>
                <input id="m_why" name="why" className={input} />
              </div>
            </div>
            <button className={btnSecondary}>Add community</button>
          </form>
        </Card>
      </div>

      <div className="mt-6 space-y-6">
        {topics.length === 0 && <Empty>No communities yet. Pick a link above and run the finder, or add one yourself.</Empty>}
        {topics.map((topic) => {
          const list = communities.filter((c) => c.topic === topic);
          const tagsByPlatform = new Map<string, string[]>();
          for (const h of hashtags.filter((h) => h.topic === topic)) {
            tagsByPlatform.set(h.platform, [...(tagsByPlatform.get(h.platform) || []), h.tag]);
          }
          const verified = list.filter((c) => c.verified).length;
          return (
            <Card
              key={topic}
              title={
                <span>
                  {topic}{" "}
                  <span className="font-normal text-stone-500">
                    · {list.length} communities, {verified} verified
                  </span>
                </span>
              }
            >
              {tagsByPlatform.size > 0 && (
                <div className="mb-4 space-y-2 border-b border-stone-100 pb-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-medium text-stone-500">Hashtags</h3>
                    <form action={deleteHashtagsAction}>
                      <input type="hidden" name="topic" value={topic} />
                      <button className="text-xs text-stone-500 hover:text-red-700">Clear</button>
                    </form>
                  </div>
                  {Array.from(tagsByPlatform.entries()).map(([platform, tags]) => (
                    <div key={platform} className="flex flex-wrap items-start gap-2">
                      <span className="w-20 shrink-0 pt-0.5 text-xs capitalize text-stone-500">
                        {platform === "x" ? "X" : platform}
                      </span>
                      <CopyChips tags={tags} />
                    </div>
                  ))}
                </div>
              )}

              {list.length === 0 ? (
                <p className="text-sm text-stone-500">No communities for this topic.</p>
              ) : (
                <ul className="divide-y divide-stone-100">
                  {list.map((c) => (
                    <li key={c.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="blue">{PLATFORM_LABEL[c.platform] || c.platform}</Badge>
                        <span className="font-medium text-stone-900">{c.name}</span>
                        <LinksBadge v={c.links_allowed} />
                        {c.verified ? <Badge tone="teal">Verified</Badge> : <Badge tone="amber">Not verified</Badge>}
                        {c.source === "ai" && <span className="text-xs text-stone-400">AI suggestion</span>}
                      </div>
                      {c.url ? (
                        <a href={c.url} target="_blank" rel="noopener noreferrer" className={`${btnLink} mt-1 inline-block break-all`}>
                          {c.url}
                        </a>
                      ) : (
                        <p className="mt-1 text-xs text-stone-500">No address given. Search for it by name and check it exists.</p>
                      )}
                      {c.why && <p className="mt-1 text-sm text-stone-600">{c.why}</p>}
                      {c.tips && (
                        <p className="mt-1 text-sm text-stone-600">
                          <span className="font-medium text-stone-700">Tip: </span>
                          {c.tips}
                        </p>
                      )}

                      <details className="mt-2">
                        <summary className="cursor-pointer text-sm text-stone-700">
                          Rules: <span className="text-stone-500">{c.promo_rules || "not recorded"}</span>
                        </summary>
                        <form action={updateRulesAction} className="mt-2 space-y-2 rounded-md bg-stone-50 p-3">
                          <input type="hidden" name="id" value={c.id} />
                          <div>
                            <label className={label}>Self-promotion rules (from the community&apos;s own rules page)</label>
                            <textarea name="promo_rules" rows={2} className={input} defaultValue={c.promo_rules} />
                          </div>
                          <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
                            <div>
                              <label className={label}>Links allowed</label>
                              <select name="links_allowed" className={input} defaultValue={c.links_allowed}>
                                <option value="yes">Yes</option>
                                <option value="restricted">Restricted</option>
                                <option value="no">No</option>
                                <option value="unknown">Unknown</option>
                              </select>
                            </div>
                            <div>
                              <label className={label}>Tips</label>
                              <input name="tips" className={input} defaultValue={c.tips} />
                            </div>
                          </div>
                          <button className={btnSecondary}>Save rules</button>
                        </form>
                      </details>

                      <div className="mt-2 flex gap-2">
                        <form action={toggleVerifiedAction}>
                          <input type="hidden" name="id" value={c.id} />
                          <button className={btnSecondary}>{c.verified ? "Mark unverified" : "I checked the rules"}</button>
                        </form>
                        <form action={deleteCommunityAction}>
                          <input type="hidden" name="id" value={c.id} />
                          <button className={btnDanger}>Remove</button>
                        </form>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
