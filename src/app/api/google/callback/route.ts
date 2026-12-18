import {cookies} from "next/headers";
import {NextResponse} from "next/server";
import {officer} from "@/server/access";
import {cookieOptions, exchangeConsent,GOOGLE_COOKIE,GOOGLE_STATE,open,seal} from "@/features/integrations/google";

export async function GET(request:Request){
  const {db,account}=await officer();
  const url=new URL(request.url);
  const target=new URL("/officer/integrations",process.env.APP_ORIGIN);
  const jar=await cookies();
  const pending=open<{member:string;state:string;verifier:string;expires:number}>(jar.get(GOOGLE_STATE)?.value);
  jar.delete(GOOGLE_STATE);
  try{
    const code=url.searchParams.get("code");
    if(!code||!pending||pending.member!==account.id||pending.state!==url.searchParams.get("state")||pending.expires<=Date.now())throw new Error();
    const tokens=await exchangeConsent(code,pending.verifier);
    const {error}=await db.rpc("chapter_google_connection",{p_connected:true});
    if(error)throw new Error();
    jar.set(GOOGLE_COOKIE,seal({...tokens,member:account.id}),cookieOptions(3600));
  }catch{target.searchParams.set("notice","Google consent could not be completed. Start again from the integrations page.");}
  return NextResponse.redirect(target);
}
