"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Dashboard" },
  { href: "/links", label: "Links" },
  { href: "/generate", label: "Write posts" },
  { href: "/queue", label: "Post queue" },
  { href: "/channels", label: "Channels" },
  { href: "/audience", label: "Audience finder" },
  { href: "/pages", label: "Landing pages" },
  { href: "/settings", label: "Settings" },
];

export function NavLinks({ horizontal = false }: { horizontal?: boolean }) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  if (horizontal) {
    return (
      <nav className="flex gap-3 overflow-x-auto text-sm">
        {ITEMS.map((i) => (
          <Link key={i.href} href={i.href} className={`whitespace-nowrap ${active(i.href) ? "font-semibold text-stone-900" : "text-stone-500"}`}>
            {i.label}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <nav className="flex flex-col gap-0.5 px-2">
      {ITEMS.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          className={`rounded-md px-2.5 py-1.5 text-sm ${
            active(i.href) ? "bg-stone-100 font-medium text-stone-900" : "text-stone-600 hover:bg-stone-50 hover:text-stone-900"
          }`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
