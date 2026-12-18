import { member } from "@/server/access";
import { csv } from "@/server/csv";
import { reportRows } from "@/features/workspaces/reports";

export async function GET(request:Request){
  await member();
  const rows=await reportRows(new URL(request.url).searchParams);
  if(!rows)return new Response("Report unavailable.",{status:404});
  return new Response(csv(rows),{headers:{"Cache-Control":"private, no-store","Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=chapter-report.csv"}});
}
