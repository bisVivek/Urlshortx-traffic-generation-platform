import "server-only";
import { z } from "zod";
import { generateJson } from "./claude";
import { LINK_PLACEHOLDER } from "./tracking";
import { PLATFORMS, type Link, type PlatformId } from "./types";

export type GeneratedPost = { platform: PlatformId; title: string; content: string };

const STYLE: Record<PlatformId, string> = {
  telegram: "Telegram channel post. Short paragraphs, a clear first line, light formatting, no more than 2 emoji, up to 600 characters.",
  discord: "Discord message for a community you run. Conversational, 2-4 short lines, under 600 characters.",
  facebook: "Facebook Page post. Friendly, 2-4 short paragraphs, one clear call to action, under 700 characters.",
  reddit:
    "Reddit post. Needs a title (under 120 characters, descriptive, no clickbait) and a body that is useful on its own: share what it is, who it helps, and one or two concrete details. Plainly disclose that you made or are sharing the resource. No hashtags, no emoji, no marketing tone.",
  x: "Post on X. The whole post including the link must fit in 280 characters (a link counts as 23). One or two relevant hashtags at most.",
  whatsapp: "WhatsApp message to share with groups you belong to. Short, personal tone, under 400 characters.",
  pinterest: "Pinterest pin description. Keyword-rich but natural, 150-400 characters, 2-4 hashtags at the end.",
};

const schema = z.object({
  posts: z.array(
    z.object({
      platform: z.string(),
      title: z.string(),
      content: z.string(),
    }),
  ),
});

const jsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["posts"],
  properties: {
    posts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["platform", "title", "content"],
        properties: {
          platform: { type: "string", enum: PLATFORMS.map((p) => p.id) },
          title: { type: "string", description: "Reddit/Pinterest title. Empty string for other platforms." },
          content: { type: "string", description: `Post text. Contains the literal placeholder ${LINK_PLACEHOLDER} exactly once where the URL goes.` },
        },
      },
    },
  },
};

const SYSTEM = `You write honest promotional posts that help a person share their own link with people who would genuinely want it.

Rules:
- Describe only what the link actually offers, based on the description given. Never invent features, numbers, reviews, testimonials, prizes or results.
- No fake urgency ("only today", "last chance"), no clickbait, no promises of money, no misleading framing about what the link is.
- Put the literal text ${LINK_PLACEHOLDER} exactly once where the URL should appear. Never write a URL yourself.
- Match each platform's style and length limit. Write in the same language as the description.
- Each variant should take a different angle (who it helps, a concrete detail, a question to the reader), not reword the same sentence.`;

export async function generateWithClaude(opts: {
  link: Link;
  platforms: PlatformId[];
  variants: number;
  tone: string;
  audience: string;
  community: string;
}): Promise<GeneratedPost[]> {
  const { link } = opts;
  const prompt = [
    `Link title: ${link.title}`,
    `Topic: ${link.topic || "(not given)"}`,
    `What's behind the link: ${link.description || "(not given; keep claims general and modest)"}`,
    `Keywords: ${link.keywords || "(none)"}`,
    opts.audience ? `Intended audience: ${opts.audience}` : "",
    opts.community ? `Where it will be posted: ${opts.community} (follow the norms of that community)` : "",
    `Tone: ${opts.tone || "friendly and plain"}`,
    "",
    `Write ${opts.variants} variant(s) for each of these platforms:`,
    ...opts.platforms.map((p) => `- ${p}: ${STYLE[p]}`),
  ]
    .filter(Boolean)
    .join("\n");

  const out = await generateJson({ system: SYSTEM, prompt, schema, jsonSchema, effort: "medium", maxTokens: 16000 });
  return out.posts
    .filter((p): p is GeneratedPost => opts.platforms.includes(p.platform as PlatformId))
    .map((p) => ({ ...p, content: ensurePlaceholder(p.content) }));
}

function ensurePlaceholder(text: string): string {
  const count = text.split(LINK_PLACEHOLDER).length - 1;
  if (count === 1) return text.trim();
  if (count === 0) return `${text.trim()}\n\n${LINK_PLACEHOLDER}`;
  // Keep the first occurrence only.
  const i = text.indexOf(LINK_PLACEHOLDER);
  return (text.slice(0, i + LINK_PLACEHOLDER.length) + text.slice(i + LINK_PLACEHOLDER.length).split(LINK_PLACEHOLDER).join("")).trim();
}

/** Simple templates used when Claude is not connected. */
export function generateFromTemplates(link: Link, platforms: PlatformId[]): GeneratedPost[] {
  const what = link.description || link.title;
  const tags = link.keywords
    .split(",")
    .map((k) => k.trim().replace(/[^\p{L}\p{N}]+/gu, ""))
    .filter(Boolean)
    .slice(0, 3)
    .map((k) => `#${k}`)
    .join(" ");
  const t: Record<PlatformId, GeneratedPost> = {
    telegram: { platform: "telegram", title: "", content: `${link.title}\n\n${what}\n\nOpen it here: ${LINK_PLACEHOLDER}` },
    discord: { platform: "discord", title: "", content: `Sharing something that might help: **${link.title}**\n${what}\n${LINK_PLACEHOLDER}` },
    facebook: { platform: "facebook", title: "", content: `${link.title}\n\n${what}\n\nTake a look: ${LINK_PLACEHOLDER}` },
    reddit: {
      platform: "reddit",
      title: link.title,
      content: `I put together / found this and thought it might be useful here.\n\n${what}\n\nLink: ${LINK_PLACEHOLDER}\n\n(Sharing my own link. Happy to answer questions.)`,
    },
    x: { platform: "x", title: "", content: `${link.title.slice(0, 180)} ${LINK_PLACEHOLDER} ${tags}`.trim() },
    whatsapp: { platform: "whatsapp", title: "", content: `${link.title}: ${what.slice(0, 200)}\n${LINK_PLACEHOLDER}` },
    pinterest: { platform: "pinterest", title: link.title, content: `${what.slice(0, 300)} ${LINK_PLACEHOLDER} ${tags}`.trim() },
  };
  return platforms.map((p) => t[p]);
}
