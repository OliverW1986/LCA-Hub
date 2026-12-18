"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { officer } from "@/server/access";
import { defaultReminder, type ShiftDay } from "./model";

export async function saveShiftSettings(form: FormData) {
  const { db } = await officer();
  const id = String(form.get("id") || "") || null;
  const settings = {
    name: String(form.get("name") ?? "").trim(),
    roles: form.getAll("role").map((value, index) => ({
      label: String(value).trim(),
      required: Number(form.getAll("required")[index]),
    })),
    starts: form.get("starts"),
    ends: form.get("ends"),
    nextDay: form.has("nextDay"),
    showHome: form.has("showHome"),
    shared: form.has("shared"),
    reminderTime: form.has("reminders") ? form.get("reminderTime") || null : null,
    reminderText: String(form.get("reminderText") || defaultReminder).trim(),
  };
  const { data, error } = await db.rpc("chapter_save_shift_schedule", {
    p_id: id, p_version: Number(form.get("version")), p_settings: settings,
  });
  if (error) {
    if (error.code === "40001") return "The schedule changed. Reload before saving.";
    if (error.code === "23514") return "Check the schedule name, reminder message and start and end times.";
    return "The schedule could not be saved. Check that role names are distinct and that every required field is filled.";
  }
  revalidatePath("/");
  revalidatePath("/shifts");
  redirect(`/officer/shifts?schedule=${data}`);
}

export async function deleteShiftSchedule(schedule: string, version: number) {
  const { db } = await officer();
  const { error } = await db.rpc("chapter_delete_shift_schedule", { p_schedule: schedule, p_version: version });
  if (error) return error.code === "40001"
    ? "The schedule changed or is no longer editable. Reload before trying again."
    : "The schedule could not be deleted. Please try again.";

  revalidatePath("/");
  revalidatePath("/shifts");
  revalidatePath("/officer/shifts");
  redirect("/officer/shifts?deleted=1");
}

export async function saveShiftDays(schedule: string, version: number, changes: {
  days: ShiftDay[]; removed: string[]; reset?: boolean;
}) {
  const { db } = await officer();
  if (changes.days.length + changes.removed.length > 370) return { error: "Choose up to 370 dates to change." };
  const result = await db.rpc("chapter_update_shift_roster", {
    p_schedule: schedule, p_version: version, p_days: changes.days,
    p_removed: changes.removed, p_reset: changes.reset ?? false,
  });
  if (result.error) {
    return { error: result.error.code === "40001"
      ? "The roster changed. Reload before saving."
      : "The roster could not be saved. Check the headcounts and make sure all assignees are active." };
  }
  revalidatePath("/");
  revalidatePath("/shifts");
  revalidatePath("/officer/shifts");
  return { version: result.data as number };
}
