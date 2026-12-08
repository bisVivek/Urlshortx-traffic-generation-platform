"use server";
import { redirect } from "next/navigation";
import { ClaudeError, claudeConfigured } from "@/lib/claude";
import { get, run } from "@/lib/db";
import { generateFromTemplates, generateWithClaude, type GeneratedPost } from "@/lib/postgen";
import { PLATFORMS, type Link, type PlatformId } from "@/lib/types";
import { int, str } from "@/lib/util";

export async function generatePosts(formData: FormData) {
  const linkId = int(formData.get("link_id"));
  const link = get<Link>("SELECT * FROM links WHERE id = ?", linkId);
  const back = (kind: "ok" | "error", msg: string, extra = ""): never =>
    redirect(`/generate?link=${linkId}${extra}&${kind}=${encodeURIComponent(msg)}`);
  if (!link) back("error", "Pick a link first.");

  const valid = new Set(PLATFORMS.map((p) => p.id as string));
  const platforms = formData.getAll("platforms").map(String).filter((p) => valid.has(p)) as PlatformId[];
  if (platforms.length === 0) back("error", "Pick at least one platform.");

  const variants = Math.min(3, Math.max(1, int(formData.get("variants"), 2)));
  const community = str(formData.get("community"));
  const pageId = int(formData.get("page_id")) || null;
  const useTemplates = str(formData.get("mode")) === "templates" || !claudeConfigured();

  let posts: GeneratedPost[];
  try {
    posts = useTemplates
      ? generateFromTemplates(link!, platforms)
      : await generateWithClaude({
          link: link!,
          platforms,
          variants,
          tone: str(formData.get("tone")),
          audience: str(formData.get("audience")),
          community,
        });
  } catch (err) {
    if (err instanceof ClaudeError) back("error", err.message);
    throw err;
  }
  if (posts.length === 0) back("error", "Nothing was generated. Try again.");

  const ids: number[] = [];
  // A subreddit name only belongs on Reddit posts.
  const isSubreddit = /^\/?r\//i.test(community);
  for (const p of posts) {
    const postCommunity = isSubreddit && p.platform !== "reddit" ? "" : community;
    const { id } = run(
      "INSERT INTO posts (link_id, platform, page_id, community, title, content, status) VALUES (?, ?, ?, ?, ?, ?, 'draft')",
      link!.id,
      p.platform,
      pageId,
      postCommunity,
      p.title,
      p.content,
    );
    ids.push(id);
  }
  back("ok", `${ids.length} draft${ids.length === 1 ? "" : "s"} added to the queue for review.`, `&batch=${ids.join(",")}`);
}
