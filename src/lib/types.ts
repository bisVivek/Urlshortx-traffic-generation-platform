export type Link = {
  id: number;
  slug: string;
  title: string;
  target_url: string;
  topic: string;
  description: string;
  keywords: string;
  archived: number;
  created_at: string;
};

export type Channel = {
  id: number;
  platform: ChannelPlatform;
  name: string;
  config: string; // JSON, see ChannelConfig
  min_interval_minutes: number;
  daily_cap: number;
  enabled: number;
  created_at: string;
};

export type ChannelPlatform = "telegram" | "discord" | "facebook";

export type ChannelConfig = {
  // telegram
  botToken?: string;
  chatId?: string;
  // discord
  webhookUrl?: string;
  // facebook page
  pageId?: string;
  pageToken?: string;
  graphVersion?: string;
};

/** Every platform a post can be written for. Auto = published by the app; manual = you post it. */
export const PLATFORMS = [
  { id: "telegram", label: "Telegram", auto: true, maxLen: 4096 },
  { id: "discord", label: "Discord", auto: true, maxLen: 2000 },
  { id: "facebook", label: "Facebook Page", auto: true, maxLen: 5000 },
  { id: "reddit", label: "Reddit", auto: false, maxLen: 10000 },
  { id: "x", label: "X", auto: false, maxLen: 280 },
  { id: "whatsapp", label: "WhatsApp", auto: false, maxLen: 2000 },
  { id: "pinterest", label: "Pinterest", auto: false, maxLen: 500 },
] as const;

export type PlatformId = (typeof PLATFORMS)[number]["id"];

/** "publishing" is a short-lived claim the publisher sets while a send is in flight. */
export type PostStatus = "draft" | "approved" | "publishing" | "published" | "failed" | "rejected";

export type Post = {
  id: number;
  link_id: number;
  platform: PlatformId;
  channel_id: number | null;
  page_id: number | null;
  community: string;
  title: string;
  content: string;
  status: PostStatus;
  scheduled_at: string | null;
  published_at: string | null;
  external_id: string | null;
  error: string | null;
  created_at: string;
};

export type Community = {
  id: number;
  topic: string;
  platform: string;
  name: string;
  url: string;
  why: string;
  promo_rules: string;
  links_allowed: "yes" | "no" | "restricted" | "unknown";
  tips: string;
  verified: number;
  source: string;
  created_at: string;
};

export type Page = {
  id: number;
  slug: string;
  link_id: number | null;
  title: string;
  summary: string;
  body: string;
  cta_text: string;
  published: number;
  created_at: string;
  updated_at: string;
};
