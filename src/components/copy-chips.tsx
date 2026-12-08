"use client";
import { useState } from "react";

/** Hashtag chips: click one to copy it, or copy them all at once. */
export function CopyChips({ tags }: { tags: string[] }) {
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      /* clipboard blocked; ignore */
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => copy(t, t)}
          className="rounded border border-stone-200 bg-stone-50 px-2 py-0.5 text-xs text-stone-700 hover:border-teal-600 hover:text-teal-800"
          title="Copy"
        >
          {copied === t ? "Copied" : t}
        </button>
      ))}
      {tags.length > 1 && (
        <button
          type="button"
          onClick={() => copy(tags.join(" "), "__all")}
          className="ml-1 text-xs font-medium text-teal-700 hover:underline underline-offset-2"
        >
          {copied === "__all" ? "Copied all" : "Copy all"}
        </button>
      )}
    </div>
  );
}
