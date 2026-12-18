"use server";

import { redirect } from "next/navigation";
import { member, officer } from "@/server/access";
import { centralInstant } from "@/server/chapter-time";
import { complete } from "@/server/data";
import { answersSchema, definitionSchema } from "./schema";

export async function publishForm(form:FormData) {
  const {db}=await officer();
  let definition: unknown;
  let opens:string|null;
  let due:string|null;
  try {
    definition=JSON.parse(String(form.get("definition")));
    opens=centralInstant(String(form.get("opens")||""));
    due=centralInstant(String(form.get("due")||""));
  } catch { redirect("/officer/forms?notice=Check%20the%20form%20definition%20and%20dates."); }
  const parsed=definitionSchema.safeParse(definition);
  if(!parsed.success) redirect("/officer/forms?notice="+encodeURIComponent(parsed.error.issues[0].message));
  const result=await db.rpc("chapter_publish_form",{
    p_form:form.get("formId")||null,p_title:String(form.get("title")||""),p_schema:parsed.data,
    p_audience:form.get("audience"),p_opens:opens,p_due:due,p_members:form.getAll("members"),p_template:form.get("mode")==="template",
    p_announcement:form.get("announcement")||null,
  });
  complete(result,"/officer/forms");
}

export async function saveAnswer(campaign:string, answers:unknown, submit:boolean) {
  const {db}=await member();
  const parsed=answersSchema.safeParse(answers);
  if(!parsed.success) return {error:"Check your answers before saving."};
  const {error}=await db.rpc("chapter_answer_form",{p_campaign:campaign,p_answers:parsed.data,p_submit:submit});
  return error?{error:error.code==="P0001"?error.message:"Your response could not be saved."}:{error:null};
}
