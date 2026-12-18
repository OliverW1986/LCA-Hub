import { z } from "zod";
import { member } from "@/server/access";

const payload=z.object({endpoint:z.url().max(2048),keys:z.object({p256dh:z.string(),auth:z.string()}).optional(),enabled:z.boolean()});
export async function POST(request:Request){
  if(request.headers.get("origin")!==process.env.APP_ORIGIN)return Response.json({error:"Origin rejected."},{status:403});
  if(Number(request.headers.get("content-length"))>4096)return Response.json({error:"Subscription is too large."},{status:413});
  const {db}=await member();
  const parsed=payload.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return Response.json({error:"Invalid subscription."},{status:400});
  const {endpoint,keys,enabled}=parsed.data;
  const {error}=await db.rpc("chapter_push",{p_endpoint:endpoint,p_keys:keys??{},p_enabled:enabled});
  return Response.json(error?{error:"Unable to update push preferences."}:{ok:true},{status:error?400:200});
}
