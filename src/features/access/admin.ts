"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { officer } from "@/server/access";
import { complete } from "@/server/data";
import { normalizePhone,phoneError } from "./phone";

export async function invite(_: {text?:string;code?:string}, form:FormData): Promise<{text?:string;code?:string}> {
  const {db}=await officer(true);
  const {data,error}=await db.rpc("chapter_invite",{p_email:String(form.get("email")).trim(),p_role:form.get("role")});
  if(error) return {text:error.code==="P0001"?error.message:"Invitation could not be created."};
  revalidatePath("/admin");
  return {code:data};
}
export async function revokeInvite(form:FormData){
  const {db}=await officer(true);
  complete(await db.rpc("chapter_revoke_invite",{p_invite:form.get("id")}),"/admin");
}
export async function memberAccess(form:FormData){
  const {db}=await officer(true);
  complete(await db.rpc("chapter_member_access",{p_member:form.get("id"),p_status:form.get("status"),p_role:form.get("role")}),"/admin");
}

export async function removeMember(form:FormData){
  const {db}=await officer(true);
  complete(await db.rpc("chapter_remove_member",{p_member:form.get("id")}),"/admin");
}

export async function editMemberProfile(form:FormData){
  const {db}=await officer(true);
  const input=form.get("phone");
  const phone=normalizePhone(input);
  if(!phone && input!=="") redirect("/admin?notice="+encodeURIComponent(phoneError));
  complete(await db.rpc("chapter_edit_member_profile",{
    p_member:form.get("id"),p_name:form.get("name"),p_phone:phone,
  }),"/admin");
}

export async function handoff(form:FormData){
  const {db}=await officer(true);
  complete(await db.rpc("chapter_handoff",{p_from:form.get("from"),p_to:form.get("to"),p_role:form.get("role")}),"/admin");
}
export async function saveChapter(form:FormData){
  const {db}=await officer(true);
  complete(await db.rpc("chapter_save_settings",{p_name:form.get("name")}),"/admin");
}
export async function createOfficerRole(form:FormData){
  const {db}=await officer(true);
  complete(await db.rpc("chapter_officer_role",{p_label:form.get("label")}),"/admin");
}


export async function reviewAccess(form: FormData) {
  const { db } = await officer(true);
  const decision = form.get("decision");
  if (decision !== "approve" && decision !== "deny") return;
  complete(await db.rpc("chapter_review_access", { p_user:form.get("id"),p_approved:decision==="approve" }),"/admin");
}
