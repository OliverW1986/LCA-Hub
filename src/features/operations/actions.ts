"use server";

import { member, officer } from "@/server/access";
import { centralInstant } from "@/server/chapter-time";
import { redirect } from "next/navigation";
import { complete } from "@/server/data";

function text(form: FormData, name: string) { return String(form.get(name) ?? "").trim(); }
function optional(form: FormData, name: string) { return text(form, name) || null; }
function time(form: FormData, name: string, path: string) {
  try { return centralInstant(optional(form,name)); }
  catch { redirect(path+"?notice="+encodeURIComponent("Choose a valid Central time.")); }
}
function integer(form: FormData, name: string) { return optional(form, name) === null ? null : Number(form.get(name)); }
function selected(form: FormData) { return form.getAll("members").map(String); }

export async function publishAnnouncement(form: FormData) {
  const { db } = await officer();
  const id = optional(form, "id");
  const args = {
    p_title: text(form,"title"), p_body: JSON.parse(text(form,"body")), p_audience: text(form,"audience"),
    p_publish: time(form,"publish",id ? `/officer/announcements/${id}` : "/officer/announcements/new"),
  };
  const result = id ? await db.rpc("chapter_edit_announcement",{ ...args,p_id:id,p_status:text(form,"status") })
    : await db.rpc("chapter_publish",{ ...args,p_draft:text(form,"status")==="draft" });
  complete(result, result.error && id ? `/officer/announcements/${id}` : result.error ? "/officer/announcements/new" : "/officer");
}
export async function createEvent(form: FormData) {
  const { db } = await officer();
  complete(await db.rpc("chapter_event",{
    p_title:text(form,"title"),p_location:text(form,"location"),p_description:text(form,"description"),p_kind:text(form,"kind"),
    p_audience:text(form,"audience"),p_start:time(form,"start","/officer/operations"),p_end:time(form,"end","/officer/operations"),
    p_capacity:integer(form,"capacity"),p_close:time(form,"close","/officer/operations"),
  }),"/officer/operations");
}
export async function registerEvent(form: FormData) {
  const { db } = await member();
  complete(await db.rpc("chapter_registration",{ p_event:text(form,"id"),p_register:text(form,"register")==="true" }),"/calendar");
}
export async function createTask(form: FormData) {
  const { db } = await officer();
  complete(await db.rpc("chapter_task",{ p_title:text(form,"title"),p_description:text(form,"description"),p_members:selected(form),p_due:time(form,"due","/officer/operations") }),"/officer/operations");
}
export async function completeTask(form: FormData) {
  const { db } = await member();
  complete(await db.rpc("chapter_complete_task",{ p_task:text(form,"id"),p_complete:text(form,"completed")==="true" }),"/tasks");
}
export async function recordAttendance(form: FormData) {
  const { db } = await officer();
  complete(await db.rpc("chapter_attendance",{ p_event:text(form,"event"),p_member:text(form,"member"),p_status:text(form,"status") }),"/officer/operations");
}
export async function saveDuty(form: FormData) {
  const { db } = await officer();
  complete(await db.rpc("chapter_duty",{ p_id:optional(form,"id"),p_title:text(form,"title"),p_member:text(form,"member"),
    p_next:text(form,"next"),p_interval:integer(form,"interval"),p_enabled:form.has("enabled") }),"/officer/operations");
}
export async function submitVolunteer(form: FormData) {
  const { db } = await member();
  complete(await db.rpc("chapter_volunteer",{ p_activity:text(form,"activity"),p_date:text(form,"date"),p_minutes:integer(form,"minutes") }),"/operations");
}
export async function reviewVolunteer(form: FormData) {
  const { db } = await officer();
  complete(await db.rpc("chapter_review_volunteer",{ p_entry:text(form,"id"),p_status:text(form,"status") }),"/officer/operations");
}
export async function markRead() {
  const { db } = await member();
  complete(await db.rpc("chapter_read_notifications"),"/notifications");
}
export async function setProfile(form: FormData) {
  const { db } = await member();
  complete(await db.rpc("chapter_profile",{ p_name:text(form,"name"),p_listed:form.has("listed"),p_share_email:form.has("share") }),"/settings");
}
export async function createAudience(form: FormData) {
  const { db } = await officer();
  complete(await db.rpc("chapter_audience",{ p_name:text(form,"name"),p_members:selected(form) }),"/officer/operations");
}
