import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const { SUPABASE_URL, SUPABASE_KEY, APP_ORIGIN } = process.env;
  if (request.nextUrl.pathname === "/" && (!SUPABASE_URL || !SUPABASE_KEY || !APP_ORIGIN) && process.env.CHAPTER_PREVIEW === "1") {
    const preview = NextResponse.redirect(new URL("/preview", request.url));
    preview.headers.set("Cache-Control", "private, no-store");
    return preview;
  }
  let response = NextResponse.next({ request });
  if (SUPABASE_URL && SUPABASE_KEY && APP_ORIGIN) {
    const db = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
      cookieOptions: { secure: APP_ORIGIN.startsWith("https:"), sameSite: "lax", httpOnly: true },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(entries) {
          for (const { name, value } of entries) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of entries) response.cookies.set(name, value, options);
        },
      },
    });
    await db.auth.getClaims();
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/((?!_next/|brand/|sw.js|manifest.webmanifest|offline.html|api/health).*)"] };
