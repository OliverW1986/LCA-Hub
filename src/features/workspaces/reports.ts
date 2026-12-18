import { readPages } from "@/server/pagination";
import { officer } from "@/server/access";
import { definitionSchema } from "@/features/forms/schema";
import { loadTable } from "@/features/tables/load";
import { calculate } from "@/features/tables/model";

export async function reportRows(params:URLSearchParams):Promise<unknown[][]|null>{
  const tableId=params.get("table"),formId=params.get("form"),versionId=params.get("version");
  if(tableId){
    const {table,columns,rows}=await loadTable(tableId);
    if(!table)return null;
    return [columns.map((column)=>column.label),...rows.map((row)=>{
      const values=calculate(columns,row.values);
      return columns.map(({id})=>values[id]);
    })];
  }
  const {db}=await officer();
  if(formId||versionId){
    const definition=formId
      ? await db.from("form_campaigns").select("form_versions!inner(schema_json)").eq("id",formId).maybeSingle()
      : await db.from("form_versions").select("schema_json").eq("id",versionId).maybeSingle();
    const raw=definition.data as unknown as {form_versions?:{schema_json:unknown};schema_json?:unknown}|null;
    const schema=definitionSchema.safeParse(raw?.form_versions?.schema_json??raw?.schema_json);
    if(!schema.success)return null;
    const responses=await readPages((first,last)=>formId
      ? db.from("form_responses").select("answers_json,submitted_at,members(display_name)").eq("campaign_id",formId)
        .eq("status","submitted").order("submitted_at").order("id").range(first,last)
      : db.from("form_imported_responses").select("answers_json,submitted_at,members(display_name)").eq("form_version_id",versionId)
        .order("submitted_at").order("id").range(first,last));
    return [["Member","Submitted at",...schema.data.fields.map(({label})=>label)],...responses.map((row)=>[
      (row.members as unknown as {display_name:string}|null)?.display_name??"",row.submitted_at,
      ...schema.data.fields.map(({id,kind})=>kind==="file"&&row.answers_json[id]?"Attachment":row.answers_json[id]),
    ])];
  }
  if(params.has("volunteer")){
    const entries=await readPages((first,last)=>db.from("volunteer_entries").select("activity,activity_date,minutes,status,members(display_name)")
      .order("activity_date").order("id").range(first,last));
    return [["Member","Activity","Date","Minutes","Status"],...entries.map((row)=>[
      (row.members as unknown as {display_name:string}|null)?.display_name??"",row.activity,row.activity_date,row.minutes,row.status,
    ])];
  }
  return null;
}
