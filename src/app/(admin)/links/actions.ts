"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { get, run } from "@/lib/db";
import { isHttpUrl, int, randomSlug, slugify, str } from "@/lib/util";

function back(path: string, kind: "ok" | "error", msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
}

function uniqueSlug(base: string): string {
  let slug = base;
  while (get("SELECT 1 FROM links WHERE slug = ?", slug)) slug = `${base}-${randomSlug(3)}`;
  return slug;
}

export async function createLink(formData: FormData) {
  const title = str(formData.get("title"));
  const target = str(formData.get("target_url"));
  if (!title) back("/links", "error", "Give the link a title.");
  if (!isHttpUrl(target)) back("/links", "error", "The short link must start with http:// or https://");
  const slug = uniqueSlug(slugify(str(formData.get("slug")) || title, 32));
  const { id } = run(
    "INSERT INTO links (slug, title, target_url, topic, description, keywords) VALUES (?, ?, ?, ?, ?, ?)",
    slug,
    title,
    target,
    str(formData.get("topic")),
    str(formData.get("description")),
    str(formData.get("keywords")),
  );
  revalidatePath("/links");
  back(`/links/${id}`, "ok", "Link added.");
}

export async function updateLink(formData: FormData) {
  const id = int(formData.get("id"));
  const target = str(formData.get("target_url"));
  if (!isHttpUrl(target)) back(`/links/${id}`, "error", "The short link must start with http:// or https://");
  run(
    "UPDATE links SET title = ?, target_url = ?, topic = ?, description = ?, keywords = ? WHERE id = ?",
    str(formData.get("title")) || "Untitled",
    target,
    str(formData.get("topic")),
    str(formData.get("description")),
    str(formData.get("keywords")),
    id,
  );
  back(`/links/${id}`, "ok", "Saved.");
}

export async function setArchived(formData: FormData) {
  const id = int(formData.get("id"));
  const archived = int(formData.get("archived"));
  run("UPDATE links SET archived = ? WHERE id = ?", archived ? 1 : 0, id);
  back(archived ? "/links" : `/links/${id}`, "ok", archived ? "Link archived." : "Link restored.");
}

export async function deleteLink(formData: FormData) {
  const id = int(formData.get("id"));
  run("DELETE FROM links WHERE id = ?", id);
  back("/links", "ok", "Link and its click history deleted.");
}

export async function addShortenerStats(formData: FormData) {
  const id = int(formData.get("link_id"));
  const date = str(formData.get("date"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) back(`/links/${id}`, "error", "Pick a date.");
  const views = Math.max(0, int(formData.get("views")));
  const earnings = Math.max(0, parseFloat(str(formData.get("earnings"))) || 0);
  // One row per link per day: replace if it exists.
  run("DELETE FROM shortener_stats WHERE link_id = ? AND date = ?", id, date);
  run(
    "INSERT INTO shortener_stats (link_id, date, views, earnings, note) VALUES (?, ?, ?, ?, ?)",
    id,
    date,
    views,
    earnings,
    str(formData.get("note")),
  );
  back(`/links/${id}`, "ok", `urlshortx numbers saved for ${date}.`);
}

export async function deleteShortenerStats(formData: FormData) {
  const id = int(formData.get("id"));
  const linkId = int(formData.get("link_id"));
  run("DELETE FROM shortener_stats WHERE id = ?", id);
  back(`/links/${linkId}`, "ok", "Entry removed.");
}
