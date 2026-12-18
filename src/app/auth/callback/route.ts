import { NextRequest, NextResponse } from "next/server";
import { client } from "@/server/supabase";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const origin = process.env.APP_ORIGIN;
  if (!origin) return new Response("Sign-in is unavailable.", { status: 503 });
  if (code) {
    const db = await client();
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/", origin));
  }
  return NextResponse.redirect(new URL("/login?notice=Sign-in%20failed.%20Try%20your%20invited%20account.", origin));
}
