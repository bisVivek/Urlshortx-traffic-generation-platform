import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AUTH_COOKIE, adminPassword, sessionToken, timingSafeEqual } from "@/lib/auth";

async function login(formData: FormData) {
  "use server";
  const password = adminPassword();
  const given = String(formData.get("password") || "");
  const next = String(formData.get("next") || "/");
  if (!password) redirect("/");
  const ok = timingSafeEqual(await sessionToken(given), await sessionToken(password));
  if (!ok) redirect(`/login?error=1&next=${encodeURIComponent(next)}`);
  (await cookies()).set(AUTH_COOKIE, await sessionToken(password), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "/";
  return (
    <div className="flex min-h-screen items-center justify-center bg-stone-50 px-4">
      <form action={login} className="w-full max-w-sm rounded-lg border border-stone-200 bg-white p-6">
        <h1 className="text-lg font-semibold text-stone-900">Shotex</h1>
        <p className="mt-1 text-sm text-stone-500">Enter the admin password.</p>
        {sp.error && <p className="mt-3 text-sm text-red-600">Wrong password.</p>}
        <input type="hidden" name="next" value={next} />
        <input
          name="password"
          type="password"
          autoFocus
          required
          className="mt-4 w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
        />
        <button className="mt-4 w-full rounded-md bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-700">
          Log in
        </button>
      </form>
    </div>
  );
}
