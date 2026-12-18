export type ShiftRole = { label: string; required: number };
export type ShiftSchedule = {
  id: string;
  name: string;
  roles: ShiftRole[];
  starts: string;
  ends: string;
  next_day: boolean;
  show_home: boolean;
  reminder_time: string | null;
  reminder_text: string;
  version: number;
  owner_id: string | null;
  shared: boolean;
};
export type ShiftDay = {
  day: string;
  status: "draft" | "published" | "not_needed";
  required: (number | null)[];
  members: string[][];
};
export type ShiftPerson = { id: string; display_name: string; has_phone: boolean };
export type HomeShift = {
  id: string;
  name: string;
  starts_at: string;
  ends_at: string;
  contacts: { role: string; name: string; phone: string | null }[] | null;
};

export const defaultReminder = "You have a {schedule} shift today as {roles}. Your shift starts at {start} Central.";

export function shiftDates(start: string, end: string, weekdays: number[]) {
  const first = new Date(start + "T00:00:00Z");
  const last = new Date(end + "T00:00:00Z");
  if (!Number.isFinite(+first) || !Number.isFinite(+last) || first > last || +last - +first >= 370 * 86400000) return [];
  const dates: string[] = [];
  for (const day = first; day <= last; day.setUTCDate(day.getUTCDate() + 1)) {
    if (weekdays.includes(day.getUTCDay())) dates.push(day.toISOString().slice(0, 10));
  }
  return dates;
}

export function roleCoverage(day: ShiftDay, roles: ShiftRole[], active: Set<string>) {
  return roles.map((role, index) => {
    const scheduled = day.status !== "not_needed";
    const required = scheduled ? day.required[index] ?? role.required : 0;
    const assigned = scheduled ? day.members[index].filter((id) => active.has(id)).length : 0;
    return { role: role.label, required, assigned, open: Math.max(required - assigned, 0) };
  });
}

export function shiftCoverage(day: ShiftDay, roles: ShiftRole[], active: Set<string>) {
  if (day.status === "not_needed") return "No shift needed";
  const openings = roleCoverage(day, roles, active).filter((role) => role.open)
    .map((role) => `${role.open} ${role.role}`);
  return openings.length ? `Needs ${openings.join(", ")}` : "Covered";
}

export const shiftDateLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", weekday: "short", month: "short", day: "numeric",
});
