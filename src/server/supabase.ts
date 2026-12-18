import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export function configured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_KEY && process.env.APP_ORIGIN);
}

export async function client() {
  if (!configured()) throw new Error("Supabase configuration is required");
  const jar = await cookies();
  return createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, {
    cookieOptions: { secure: process.env.APP_ORIGIN!.startsWith("https:"), sameSite: "lax", httpOnly: true },
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (entries) => {
        try {
          for (const { name, value, options } of entries) jar.set(name, value, options);
        } catch {
          // The request proxy refreshes cookies before read-only Server Components run.
        }
      },
    },
  });
}
