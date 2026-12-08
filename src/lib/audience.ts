import "server-only";
import { z } from "zod";
import { generateJson } from "./claude";
import { run } from "./db";

const PLATFORMS = ["reddit", "telegram", "discord", "facebook", "forum", "other"] as const;
const LINKS_ALLOWED = ["yes", "no", "restricted", "unknown"] as const;
const TAG_PLATFORMS = ["instagram", "x", "tiktok", "linkedin", "any"] as const;

const AudienceSchema = z.object({
  communities: z
    .array(
      z.object({
        platform: z.enum(PLATFORMS),
        name: z.string(),
        url: z.string(),
        why: z.string(),
        promo_rules: z.string(),
        links_allowed: z.enum(LINKS_ALLOWED),
        tips: z.string(),
      }),
    )
    .max(12),
  hashtags: z
    .array(
      z.object({
        platform: z.enum(TAG_PLATFORMS),
        tag: z.string(),
      }),
    )
    .max(25),
});

export type AudienceResult = z.infer<typeof AudienceSchema>;

const AUDIENCE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["communities", "hashtags"],
  properties: {
    communities: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["platform", "name", "url", "why", "promo_rules", "links_allowed", "tips"],
        properties: {
          platform: { type: "string", enum: [...PLATFORMS] },
          name: { type: "string" },
          url: { type: "string" },
          why: { type: "string" },
          promo_rules: { type: "string" },
          links_allowed: { type: "string", enum: [...LINKS_ALLOWED] },
          tips: { type: "string" },
        },
      },
    },
    hashtags: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["platform", "tag"],
        properties: {
          platform: { type: "string", enum: [...TAG_PLATFORMS] },
          tag: { type: "string" },
        },
      },
    },
  },
} as const;

const SYSTEM = `You help a person find online communities where sharing a useful resource about a topic would be welcome, so they can reach genuinely interested people.

Rules:
- Be honest about uncertainty. If you are not sure a community exists or what its exact address is, leave "url" as an empty string and say so in "why". Never invent URLs, member counts, activity levels or moderator names. Do not mention member counts at all.
- Prefer communities that explicitly allow sharing resources, have a weekly self-promotion thread, or a dedicated resources channel. Include a few where the topic fits but promotion is restricted, and say how to take part properly (e.g. answer questions, use the promo thread).
- "promo_rules": what the community most likely allows about self-promotion and links, in one or two sentences. Say "Unknown — check the rules" when you don't know.
- "links_allowed": "yes" if links are generally fine, "restricted" if only in certain threads or with conditions, "no" if links/self-promotion are banned, "unknown" otherwise.
- Many subreddits and groups ban URL shorteners and monetized link shorteners. Flag that clearly in "promo_rules" and "tips" wherever it is likely, and suggest linking to a real content page instead.
- "tips": one or two concrete, respectful suggestions for contributing (value first, follow the posting format, disclose the link is yours).
- Hashtags: about 15 total, relevant and actually used for this topic, split by platform (instagram, x, tiktok, linkedin, or "any"). Include the leading #. No banned or spammy tags.
- A human will open and verify every suggestion before posting anything. Write for that person.`;

export async function findAudience(topic: string, description: string, keywords: string): Promise<AudienceResult> {
  const prompt = [
    `Topic: ${topic}`,
    description ? `What is being shared: ${description}` : "",
    keywords ? `Keywords: ${keywords}` : "",
    "",
    "Suggest up to 10 communities across Reddit, Telegram, Discord, Facebook groups and forums, plus about 15 hashtags.",
  ]
    .filter(Boolean)
    .join("\n");

  return generateJson({
    system: SYSTEM,
    prompt,
    schema: AudienceSchema,
    jsonSchema: AUDIENCE_JSON_SCHEMA as unknown as Record<string, unknown>,
    effort: "medium",
    maxTokens: 16000,
  });
}

function normalizeTag(tag: string): string {
  const t = tag.trim().replace(/\s+/g, "");
  if (!t) return "";
  return t.startsWith("#") ? t : `#${t}`;
}

/** Store an AI result: communities unverified, hashtags de-duplicated per topic. */
export function saveAudience(topic: string, result: AudienceResult): { communities: number; hashtags: number } {
  let c = 0;
  for (const com of result.communities.slice(0, 10)) {
    if (!com.name.trim()) continue;
    const url = /^https?:\/\//i.test(com.url.trim()) ? com.url.trim() : "";
    run(
      `INSERT INTO communities (topic, platform, name, url, why, promo_rules, links_allowed, tips, verified, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'ai')`,
      topic,
      com.platform,
      com.name.trim(),
      url,
      com.why.trim(),
      com.promo_rules.trim(),
      com.links_allowed,
      com.tips.trim(),
    );
    c++;
  }
  let h = 0;
  const seen = new Set<string>();
  for (const ht of result.hashtags) {
    const tag = normalizeTag(ht.tag);
    const key = `${ht.platform}|${tag.toLowerCase()}`;
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    const r = run(
      `INSERT INTO hashtags (topic, platform, tag)
       SELECT ?, ?, ? WHERE NOT EXISTS (
         SELECT 1 FROM hashtags WHERE topic = ? AND platform = ? AND lower(tag) = lower(?)
       )`,
      topic,
      ht.platform,
      tag,
      topic,
      ht.platform,
      tag,
    );
    h += r.changes;
  }
  return { communities: c, hashtags: h };
}
