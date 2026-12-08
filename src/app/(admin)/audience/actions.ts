"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { get, run } from "@/lib/db";
import { findAudience, saveAudience } from "@/lib/audience";
import { ClaudeError } from "@/lib/claude";
import { int, isHttpUrl, str } from "@/lib/util";
import type { Link } from "@/lib/types";

function back(params: Record<string, string>): never {
  revalidatePath("/audience");
  redirect(`/audience?${new URLSearchParams(params)}`);
}

export async function findAction(formData: FormData) {
  const linkId = int(formData.get("link_id"));
  let topic = str(formData.get("topic"));
  let description = str(formData.get("description"));
  let keywords = str(formData.get("keywords"));

  if (linkId) {
    const link = get<Link>("SELECT * FROM links WHERE id = ?", linkId);
    if (link) {
      topic = topic || link.topic || link.title;
      description = description || link.description;
      keywords = keywords || link.keywords;
    }
  }
  if (!topic) back({ error: "Pick a link or type a topic first." });

  let saved: { communities: number; hashtags: number };
  try {
    const result = await findAudience(topic, description, keywords);
    saved = saveAudience(topic, result);
  } catch (err) {
    if (err instanceof ClaudeError) back({ error: err.message, topic });
    throw err;
  }
  back({
    ok: `Found ${saved.communities} communities and ${saved.hashtags} new hashtags for "${topic}". Verify each one before posting.`,
    topic,
  });
}

export async function addCommunityAction(formData: FormData) {
  const topic = str(formData.get("topic"));
  const platform = str(formData.get("platform")) || "other";
  const name = str(formData.get("name"));
  const url = str(formData.get("url"));
  if (!name) back({ error: "Community name is required." });
  if (url && !isHttpUrl(url)) back({ error: "Community URL must start with http:// or https://" });
  run(
    `INSERT INTO communities (topic, platform, name, url, why, promo_rules, links_allowed, tips, verified, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, '', 1, 'manual')`,
    topic || "General",
    platform,
    name,
    url,
    str(formData.get("why")),
    str(formData.get("promo_rules")),
    str(formData.get("links_allowed")) || "unknown",
  );
  back({ ok: `Added ${name}.` });
}

export async function toggleVerifiedAction(formData: FormData) {
  const id = int(formData.get("id"));
  run("UPDATE communities SET verified = CASE verified WHEN 1 THEN 0 ELSE 1 END WHERE id = ?", id);
  back({ ok: "Updated." });
}

export async function updateRulesAction(formData: FormData) {
  const id = int(formData.get("id"));
  const linksAllowed = str(formData.get("links_allowed"));
  const allowed = ["yes", "no", "restricted", "unknown"].includes(linksAllowed) ? linksAllowed : "unknown";
  run(
    "UPDATE communities SET promo_rules = ?, links_allowed = ?, tips = ? WHERE id = ?",
    str(formData.get("promo_rules")),
    allowed,
    str(formData.get("tips")),
    id,
  );
  back({ ok: "Rules saved." });
}

export async function deleteCommunityAction(formData: FormData) {
  run("DELETE FROM communities WHERE id = ?", int(formData.get("id")));
  back({ ok: "Community removed." });
}

export async function deleteHashtagsAction(formData: FormData) {
  const topic = str(formData.get("topic"));
  run("DELETE FROM hashtags WHERE topic = ?", topic);
  back({ ok: `Hashtags for "${topic}" cleared.` });
}
