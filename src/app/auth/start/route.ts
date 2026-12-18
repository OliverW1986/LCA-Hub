import { NextResponse } from "next/server";
import { client, configured } from "@/server/supabase";

export async function POST(request: Request) {
  const origin = process.env.APP_ORIGIN;
  if (!origin || !configured()) {
    return new Response("Sign-in is unavailable.", { status: 503 });
  }
  if (request.headers.get("origin") !== new URL(origin).origin) {
    return new Response("Invalid origin.", { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const provider = form?.get("provider");
  if (provider !== "google" && provider !== "azure") {
    return NextResponse.redirect(new URL("/login", origin), 303);
  }

  const db = await client();
  const { data, error } = await db.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: new URL("/auth/callback", origin).href,
      scopes: provider === "azure" ? "email" : undefined,
    },
  });
  if (error || !data.url) {
    const login = new URL("/login", origin);
    login.searchParams.set("notice", "Sign-in could not start.");
    return NextResponse.redirect(login, 303);
  }

  const authorize = new URL(data.url);
  const publicAuth = process.env.SUPABASE_AUTH_PUBLIC_URL;
  // Send the browser through the public gateway that owns /auth/v1/authorize.
  const destination = publicAuth
    ? new URL(authorize.pathname + authorize.search, publicAuth)
    : authorize;
  return NextResponse.redirect(destination, 303);
}
