"use server";
import {officer} from "@/server/access";
import {complete} from "@/server/data";

export async function workspace(form:FormData){
  const {db}=await officer();
  complete(await db.rpc("chapter_workspace",{p_id:form.get("id")||null,p_title:form.get("name"),p_widgets:form.getAll("widgets"),p_role:form.get("role")}),"/officer/workspaces");
}
export async function automation(form:FormData){
  const {db}=await officer();
  complete(await db.rpc("chapter_automation",{p_id:form.get("id")||null,p_label:form.get("label"),p_kind:form.get("kind"),p_lead:Number(form.get("lead")),p_enabled:form.has("enabled")}),"/officer/workspaces");
}
