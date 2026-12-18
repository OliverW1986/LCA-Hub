"use server";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {officer} from "@/server/access";
import {complete} from "@/server/data";
import {definitionSchema} from "@/features/forms/schema";
import {reportRows} from "@/features/workspaces/reports";
import {formPreview,GOOGLE_COOKIE,googleApi,googleQuestions,googleToken,sheetPreview,sourceId} from "./google";

const PATH="/officer/integrations";
const value=(form:FormData,name:string)=>String(form.get(name)??"").trim();
function notice(message:string):never{redirect(PATH+"?notice="+encodeURIComponent(message));}
export async function disconnectGoogle(){
  const {db}=await officer();
  (await cookies()).delete(GOOGLE_COOKIE);
  complete(await db.rpc("chapter_google_connection",{p_connected:false}),PATH);
}
export async function previewGoogle(form:FormData){
  const {db,account}=await officer();
  const token=await googleToken(account.id);
  if(!token)notice("Connect your Google account before importing.");
  const kind=value(form,"kind")==="sheet"?"sheet_import":"form_import";
  let source:string;
  let payload:unknown;
  try{
    const id=sourceId(value(form,"source"));
    const tab=value(form,"tab")||"Sheet1";
    source=kind==="sheet_import"?id+":"+tab:id;
    payload=kind==="sheet_import"?await sheetPreview(token,id,tab):await formPreview(token,id);
    if(JSON.stringify(payload).length>3600000)throw new Error("The preview is too large. Import a smaller data set.");
  }catch(error){notice(error instanceof Error?error.message:"Google preview failed.");}
  const {data,error}=await db.rpc("chapter_stage_transfer",{p_kind:kind,p_source:source,p_payload:payload});
  if(error)notice(error.code==="P0001"?error.message:"Preview could not be saved.");
  redirect(PATH+"?run="+encodeURIComponent(data));
}
export async function commitGoogle(form:FormData){
  const {db}=await officer();
  const id=value(form,"id");
  complete(await db.rpc("chapter_commit_transfer",{p_run:id,p_key:Number(value(form,"key")),p_name:value(form,"name")}),PATH+"?run="+encodeURIComponent(id));
}

export async function exportGoogle(form:FormData){
  const {db,account}=await officer();
  const token=await googleToken(account.id);
  if(!token)notice("Connect your Google account before exporting.");
  const selection=value(form,"source");
  const [kind,id]=selection.split(":");
  const asForm=value(form,"format")==="form";
  if(!["form","table","version","volunteer"].includes(kind)||(!id&&kind!=="volunteer"))notice("Choose a report to export.");
  if(asForm&&kind!=="form")notice("Choose a published chapter form to export its definition.");
  const title=value(form,"title").slice(0,100)||"Chapter export";
  const rows=await reportRows(new URLSearchParams({[kind]:id??"1"}));
  if(!rows)notice("You do not have access to that report.");
  const staged=await db.rpc("chapter_stage_transfer",{p_kind:asForm?"form_export":"sheet_export",p_source:selection,p_payload:{title}});
  if(staged.error)notice("Could not start the export.");
  const result:Record<string,unknown>={};
  try{
    if(asForm){
      const {data}=await db.from("form_campaigns").select("form_versions!inner(schema_json)").eq("id",id).single();
      const definition=definitionSchema.parse((data?.form_versions as unknown as {schema_json:unknown})?.schema_json);
      const mapped=googleQuestions(definition);
      if(mapped.optionsSkipped.length&&!form.has("confirm"))throw new Error("Review the fields that Google Forms cannot map faithfully and confirm export.");
      if(!mapped.requests.length)throw new Error("No compatible fields to export.");
      result.mapping=mapped.optionsSkipped;
      const created=await googleApi<{formId:string}>(token,"/v1/forms",{info:{title}});
      result.formId=created.formId;
      await googleApi(token,`/v1/forms/${created.formId}:batchUpdate`,{requests:mapped.requests});
      await googleApi(token,`/v1/forms/${created.formId}:setPublishSettings`,{publishSettings:{publishState:{isPublished:false,isAcceptingResponses:false}}});
    }
    const sheet=await googleApi<{spreadsheetId:string}>(token,"/v4/spreadsheets",{properties:{title:asForm?`${title} responses`:title},sheets:[{properties:{title:"Chapter data"}}]});
    result.sheetId=sheet.spreadsheetId;
    const range=encodeURIComponent("'Chapter data'!A1");
    await googleApi(token,`/v4/spreadsheets/${sheet.spreadsheetId}/values/${range}?valueInputOption=RAW`,{
      range:"'Chapter data'!A1",values:rows.map((row)=>row.map((item)=>Array.isArray(item)?item.join(", "):item??"")),
    },"PUT");
    await db.rpc("chapter_finish_export",{p_run:staged.data,p_result:result,p_ok:true});
  }catch(error){
    await db.rpc("chapter_finish_export",{p_run:staged.data,p_result:{...result,error:error instanceof Error?error.message:"Export failed."},p_ok:false});
  }
  redirect(PATH+"?run="+encodeURIComponent(staged.data));
}
