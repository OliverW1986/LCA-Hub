import { NextRequest, NextResponse } from "next/server";

export function GET(request: NextRequest) {
  const origin = process.env.APP_ORIGIN;
  if (!origin) return new Response("Invitations are unavailable.", { status: 503 });
  const token = request.nextUrl.searchParams.get("token");
  const response = NextResponse.redirect(new URL("/join", origin));
  response.headers.set("Referrer-Policy", "no-referrer");
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    response.cookies.set("chapter-invite", token, {
      httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), maxAge: 604800, path: "/",
    });
  }
  return response;
}
