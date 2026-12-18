"use server";

import { z } from "zod";
import { member,officer } from "@/server/access";
import { complete } from "@/server/data";

const str=(form:FormData,name:string)=>String(form.get(name)??"").trim();
const manage=(id:string)=>`/officer/tables/${id}`;

export async function newTable(form:FormData){
  const {db}=await officer();
  const result=await db.rpc("chapter_table",{p_name:str(form,"name"),p_audience:str(form,"audience"),p_personal:form.has("personal")});
  complete(result,result.data?manage(result.data):"/officer/tables");
}
export async function newColumn(form:FormData){
  const {db}=await officer();
  const id=str(form,"table");
  complete(await db.rpc("chapter_column",{
    p_table:id,p_label:str(form,"label"),p_type:str(form,"type"),p_editors:form.getAll("editors"),
    p_choices:str(form,"choices").split("\n").map((choice)=>choice.trim()).filter(Boolean),
    p_formula:{op:str(form,"op"),left:str(form,"left"),right:str(form,"right")},
  }),manage(id));
}
export async function columnAccess(form:FormData){
  const {db}=await officer();
  complete(await db.rpc("chapter_column_access",{p_column:str(form,"column"),p_editors:form.getAll("editors")}),manage(str(form,"table")));
}
export async function newRow(form:FormData){
  const {db}=await officer();
  const id=str(form,"table");
  complete(await db.rpc("chapter_row",{p_table:id,p_member:str(form,"member")||null}),manage(id));
}
export async function saveRow(id:string,revision:number,values:unknown){
  const {db}=await member();
  const parsed=z.record(z.uuid(),z.union([z.string().max(4000),z.number(),z.boolean(),z.null()])).safeParse(values);
  if(!parsed.success) return {error:"Enter valid values before saving."};
  const {data,error}=await db.rpc("chapter_save_row",{p_row:id,p_revision:revision,p_values:parsed.data});
  return error?{error:error.code==="40001"||error.code==="P0001"?error.message:"The row could not be saved."}:{revision:Number(data)};
}
export async function saveView(table:string,name:string,config:unknown){
  const {db}=await member();
  const parsed=z.object({search:z.string().max(140),sort:z.array(z.object({id:z.uuid(),desc:z.boolean()})).max(40)}).safeParse(config);
  if(!parsed.success||!name.trim()||name.length>80)return {error:"Enter a valid view name."};
  const {error}=await db.rpc("chapter_save_view",{p_table:table,p_name:name.trim(),p_config:parsed.data});
  return {error:error?"The view could not be saved.":null};
}
