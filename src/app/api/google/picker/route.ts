import {officer} from "@/server/access";
import {googleToken} from "@/features/integrations/google";

export async function POST(request:Request){
  if(request.headers.get("origin")!==process.env.APP_ORIGIN)return Response.json({error:"Origin rejected."},{status:403});
  const {account}=await officer();
  const access=await googleToken(account.id);
  const apiKey=process.env.GOOGLE_PICKER_API_KEY;
  const appId=process.env.GOOGLE_PICKER_APP_ID;
  if(!access||!apiKey||!appId)return Response.json({error:"Google Picker is unavailable."},{status:404});
  return Response.json({access,apiKey,appId},{headers:{"Cache-Control":"private, no-store"}});
}
