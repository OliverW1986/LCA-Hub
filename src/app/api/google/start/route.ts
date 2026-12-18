import {NextResponse} from "next/server";
import {officer} from "@/server/access";
import {cookieOptions,GOOGLE_STATE,googleConfigured,startConsent} from "@/features/integrations/google";
export async function GET(){
  const {account}=await officer();
  if(!googleConfigured())return new Response("Google integration is unavailable.",{status:503});
  const consent=startConsent(account.id);
  const result=NextResponse.redirect(consent.url);
  result.cookies.set(GOOGLE_STATE,consent.stateCookie,cookieOptions(600));
  return result;
}
