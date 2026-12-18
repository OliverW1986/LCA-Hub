import { client, configured } from "@/server/supabase";
export async function GET() {
  try {
    if (!configured()) return Response.json({ status: "unavailable" }, { status: 503 });
    const { error } = await (await client()).rpc("chapter_health");
    return Response.json({ status: error ? "unavailable" : "ok" }, { status: error ? 503 : 200 });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
