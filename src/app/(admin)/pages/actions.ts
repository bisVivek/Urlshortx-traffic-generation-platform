"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { get, run, sqlNow } from "@/lib/db";
import { ClaudeError, generateJson } from "@/lib/claude";
import { int, slugify, str } from "@/lib/util";
import type { Link, Page } from "@/lib/types";

function go(path: string, params: Record<string, string>): never {
  revalidatePath("/pages");
  redirect(`${path}?${new URLSearchParams(params)}`);
}

/** Slug that no other page uses (appends -2, -3, ... when taken). */
function uniqueSlug(wanted: string, exceptId = 0): string {
  const base = slugify(wanted || "page", 60);
  let slug = base;
  for (let n = 2; get("SELECT id FROM pages WHERE slug = ? AND id != ?", slug, exceptId); n++) slug = `${base}-${n}`;
  return slug;
}

function linkIdOrNull(v: FormDataEntryValue | null): number | null {
  const id = int(v);
  if (!id) return null;
  return get<{ id: number }>("SELECT id FROM links WHERE id = ?", id) ? id : null;
}

// ---------- Claude draft ----------

const DraftSchema = z.object({
  title: z.string(),
  summary: z.string(),
  body: z.string(),
  cta_text: z.string(),
});

const DRAFT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "summary", "body", "cta_text"],
  properties: {
    title: { type: "string" },
    summary: { type: "string" },
    body: { type: "string" },
    cta_text: { type: "string" },
  },
};

const DRAFT_SYSTEM = `You write short, genuinely useful web articles that a person publishes on their own landing page. The page ends with a button to a resource they share.

Rules:
- 400 to 800 words of original, practical content about the topic: explain, give steps, examples or a checklist. The reader should learn something even if they never click.
- Mention the shared resource naturally where it helps; don't turn the article into an ad.
- No invented facts, statistics, testimonials, reviews, quotes, prices or guarantees. If you are unsure of a detail, leave it out.
- No pressure tactics ("click now", "limited time", "before it's gone"), no clickbait.
- Format "body" as simple markdown: ## and ### headings, short paragraphs, "- " bullet lists, numbered lists, **bold**. No HTML, no images, no links (the page adds its own button). Do not repeat the title as a heading.
- "title": clear and specific, under 70 characters. "summary": one or two sentences, under 160 characters, used as the meta description.
- "cta_text": a short, honest button label (2 to 5 words) describing what the link opens.`;

async function draft(topic: string, link: Link | undefined) {
  const prompt = [
    `Topic: ${topic}`,
    link?.title ? `Resource being shared: ${link.title}` : "",
    link?.description ? `About the resource: ${link.description}` : "",
    link?.keywords ? `Keywords: ${link.keywords}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return generateJson({
    system: DRAFT_SYSTEM,
    prompt,
    schema: DraftSchema,
    jsonSchema: DRAFT_JSON_SCHEMA,
    effort: "medium",
    maxTokens: 16000,
  });
}

// ---------- actions ----------

export async function createPageAction(formData: FormData) {
  const title = str(formData.get("title"));
  if (!title) go("/pages/new", { error: "Title is required." });
  const { id } = run(
    `INSERT INTO pages (slug, link_id, title, summary, body, cta_text, published) VALUES (?, ?, ?, ?, ?, ?, 0)`,
    uniqueSlug(str(formData.get("slug")) || title),
    linkIdOrNull(formData.get("link_id")),
    title,
    str(formData.get("summary")),
    str(formData.get("body")),
    str(formData.get("cta_text")) || "Open the link",
  );
  go(`/pages/${id}`, { ok: "Page created as a draft." });
}

export async function createDraftWithClaudeAction(formData: FormData) {
  const linkId = linkIdOrNull(formData.get("link_id"));
  const link = linkId ? get<Link>("SELECT * FROM links WHERE id = ?", linkId) : undefined;
  const topic = str(formData.get("topic")) || link?.topic || link?.title || "";
  if (!topic) go("/pages/new", { error: "Pick a link or type a topic for Claude to write about." });

  let d: z.infer<typeof DraftSchema>;
  try {
    d = await draft(topic, link);
  } catch (err) {
    if (err instanceof ClaudeError) go("/pages/new", { error: err.message });
    throw err;
  }
  const { id } = run(
    `INSERT INTO pages (slug, link_id, title, summary, body, cta_text, published) VALUES (?, ?, ?, ?, ?, ?, 0)`,
    uniqueSlug(d.title),
    linkId,
    d.title.trim(),
    d.summary.trim(),
    d.body.trim(),
    d.cta_text.trim() || "Open the link",
  );
  go(`/pages/${id}`, { ok: "Draft written. Read it through, edit anything that's off, then publish." });
}

export async function redraftAction(formData: FormData) {
  const id = int(formData.get("id"));
  const page = get<Page>("SELECT * FROM pages WHERE id = ?", id);
  if (!page) go("/pages", { error: "Page not found." });
  const link = page.link_id ? get<Link>("SELECT * FROM links WHERE id = ?", page.link_id) : undefined;
  const topic = str(formData.get("topic")) || link?.topic || page.title;

  let d: z.infer<typeof DraftSchema>;
  try {
    d = await draft(topic, link);
  } catch (err) {
    if (err instanceof ClaudeError) go(`/pages/${id}`, { error: err.message });
    throw err;
  }
  run(
    `UPDATE pages SET title = ?, summary = ?, body = ?, cta_text = ?, published = 0, updated_at = ? WHERE id = ?`,
    d.title.trim(),
    d.summary.trim(),
    d.body.trim(),
    d.cta_text.trim() || page.cta_text,
    sqlNow(),
    id,
  );
  go(`/pages/${id}`, { ok: "New draft written. The page was unpublished until you review it." });
}

export async function updatePageAction(formData: FormData) {
  const id = int(formData.get("id"));
  const page = get<Page>("SELECT * FROM pages WHERE id = ?", id);
  if (!page) go("/pages", { error: "Page not found." });
  const title = str(formData.get("title"));
  if (!title) go(`/pages/${id}`, { error: "Title is required." });
  const published = formData.get("published") === "on" ? 1 : 0;
  const body = str(formData.get("body"));
  if (published && !body) go(`/pages/${id}`, { error: "Add some content before publishing." });

  run(
    `UPDATE pages SET slug = ?, link_id = ?, title = ?, summary = ?, body = ?, cta_text = ?, published = ?, updated_at = ? WHERE id = ?`,
    uniqueSlug(str(formData.get("slug")) || title, id),
    linkIdOrNull(formData.get("link_id")),
    title,
    str(formData.get("summary")),
    body,
    str(formData.get("cta_text")) || "Open the link",
    published,
    sqlNow(),
    id,
  );
  go(`/pages/${id}`, { ok: published ? "Saved and published." : "Saved as draft." });
}

export async function deletePageAction(formData: FormData) {
  run("DELETE FROM pages WHERE id = ?", int(formData.get("id")));
  go("/pages", { ok: "Page deleted." });
}
