import { NavLinks } from "@/components/nav";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-52 shrink-0 border-r border-stone-200 bg-white md:block">
        <div className="px-4 py-4">
          <div className="text-base font-semibold tracking-tight text-stone-900">Shotex</div>
          <div className="text-xs text-stone-500">Link promotion</div>
        </div>
        <NavLinks />
      </aside>
      <div className="min-w-0 flex-1">
        <div className="border-b border-stone-200 bg-white px-4 py-2 md:hidden">
          <NavLinks horizontal />
        </div>
        <main className="mx-auto max-w-6xl px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}
