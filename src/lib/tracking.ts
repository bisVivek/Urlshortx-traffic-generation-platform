import "server-only";
import crypto from "node:crypto";
import { get, getSetting, setSetting } from "./db";
import type { Link, Page, Post } from "./types";

/** Public address of this app, e.g. https://go.example.com. Needed for click tracking. */
export function publicBaseUrl(): string | null {
  const raw = (process.env.PUBLIC_BASE_URL || getSetting("public_base_url") || "").trim();
  return raw ? raw.replace(/\/+$/, "") : null;
}

const BOT_RE =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|facebot|embedly|whatsapp|telegram|discord|slack|skype|linkedin|pinterest|redditbot|headless|phantom|python-requests|curl|wget|httpclient|axios|node-fetch|go-http|java\/|monitor|uptime|lighthouse/i;

export function isBot(userAgent: string): boolean {
  if (!userAgent || userAgent.length < 12) return true;
  return BOT_RE.test(userAgent);
}

function salt(): string {
  let s = getSetting("visitor_salt");
  if (!s) {
    s = crypto.randomBytes(16).toString("hex");
    setSetting("visitor_salt", s);
  }
  return s;
}

/** Anonymous visitor id: salted hash of IP + user agent. Raw IPs are never stored. */
export function visitorHash(ip: string, userAgent: string): string {
  return crypto.createHash("sha256").update(`${salt()}|${ip}|${userAgent}`).digest("hex").slice(0, 32);
}

export function clientIp(headers: Headers): string {
  const fwd = headers.get("cf-connecting-ip") || headers.get("x-forwarded-for") || headers.get("x-real-ip") || "";
  return fwd.split(",")[0].trim() || "unknown";
}

/** Clean a source label from a query string. */
export function cleanSource(s: string | null | undefined): string {
  const v = (s || "direct").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
  return v || "direct";
}

/** URL to share for a link. Goes through /go/<slug> when the app is public, otherwise the raw short link. */
export function trackedLinkUrl(link: Pick<Link, "slug" | "target_url">, source: string, postId?: number): string {
  const base = publicBaseUrl();
  if (!base) return link.target_url;
  const qs = new URLSearchParams({ s: source });
  if (postId) qs.set("p", String(postId));
  return `${base}/go/${link.slug}?${qs}`;
}

export function pageUrl(page: Pick<Page, "slug">, source?: string, postId?: number): string | null {
  const base = publicBaseUrl();
  if (!base) return null;
  const qs = new URLSearchParams();
  if (source) qs.set("s", source);
  if (postId) qs.set("p", String(postId));
  const q = qs.toString();
  return `${base}/p/${page.slug}${q ? `?${q}` : ""}`;
}

export const LINK_PLACEHOLDER = "{link}";

/**
 * Final text of a post, with {link} replaced. If the post points at a landing page
 * (and the app is public) the page URL is used, otherwise the tracked short link.
 */
export function renderPostContent(post: Pick<Post, "id" | "content" | "platform" | "page_id" | "link_id">): string {
  const link = get<Link>("SELECT * FROM links WHERE id = ?", post.link_id);
  if (!link) return post.content;
  let url = trackedLinkUrl(link, post.platform, post.id);
  if (post.page_id) {
    const page = get<Page>("SELECT * FROM pages WHERE id = ? AND published = 1", post.page_id);
    const pu = page ? pageUrl(page, post.platform, post.id) : null;
    if (pu) url = pu;
  }
  return post.content.includes(LINK_PLACEHOLDER)
    ? post.content.split(LINK_PLACEHOLDER).join(url)
    : `${post.content}\n\n${url}`;
}
