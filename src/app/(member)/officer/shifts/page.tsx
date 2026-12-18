import Link from "next/link";
import { Heading, Notice } from "@/components/ui/controls";
import { ShiftRoster } from "@/features/shifts/roster";
import { ShiftScheduleRemoval, ShiftSettings } from "@/features/shifts/settings";
import type { ShiftDay, ShiftPerson, ShiftSchedule } from "@/features/shifts/model";
import { officer } from "@/server/access";
import { centralInput } from "@/server/chapter-time";

type StoredDay = Pick<ShiftDay, "day" | "status" | "required"> & {
  shift_assignments: { member_id: string; role_index: number }[];
};

export default async function OfficerShifts({ searchParams }: {
  searchParams: Promise<{ schedule?: string; year?: string; new?: string; deleted?: string }>;
}) {
  const { db, account } = await officer();
  const query = await searchParams;
  const currentYear = Number(centralInput(new Date().toISOString()).slice(0, 4));
  const year = query.year && /^20\d{2}$/.test(query.year) ? Number(query.year) : currentYear;
  const result = await db.from("shift_schedules").select("id,name,roles,starts,ends,next_day,show_home,reminder_time,reminder_text,version,owner_id,shared")
    .order("name");
  if (result.error) throw new Error("Shift schedules are unavailable");
  const schedules = result.data as ShiftSchedule[];
  const schedule = schedules.find((item) => item.id === query.schedule) ?? schedules.find((item) => item.show_home) ?? schedules[0];

  const notice = query.deleted === "1" ? "Schedule deleted." : undefined;

  if (query.new || !schedule) return <>
    <Heading title="Shift schedules" action={schedule && <Link className="button secondary" href="/officer/shifts">View rosters</Link>}/>
    <Notice text={notice}/>
    <ShiftSettings/>
  </>;

  const [days, people, conflicts] = await Promise.all([
    db.from("shift_days").select("day,status,required,shift_assignments(member_id,role_index)")
      .eq("schedule_id", schedule.id).gte("day", `${year}-01-01`).lte("day", `${year}-12-31`).order("day"),
    db.rpc("chapter_shift_picker"),
    db.rpc("chapter_shift_conflicts", {
      p_schedule: schedule.id, p_first: `${year}-01-01`, p_last: `${year}-12-31`,
    }),
  ]);
  const roster = (days.data as StoredDay[] | null ?? []).map((row): ShiftDay => ({
    day: row.day,
    status: row.status,
    required: schedule.roles.map((_, index) => row.required[index] ?? null),
    members: schedule.roles.map((_, index) => row.shift_assignments.filter((assignment) => assignment.role_index === index)
      .map((assignment) => assignment.member_id)),
  }));
  const editable = schedule.shared || schedule.owner_id === account.id || account.admin;
  const scheduleUrl = `/officer/shifts?schedule=${schedule.id}`;
  return <>
    <Heading title="Shift schedules" action={<Link className="button primary" href="/officer/shifts?new=1">New schedule</Link>}/>
    <div className="stack">
      <Notice text={notice}/>
      <nav aria-label="Schedules" className="row">{schedules.map((item) =>
        <Link key={item.id} href={`/officer/shifts?schedule=${item.id}&year=${year}`}
          className={`button ${item.id === schedule.id ? "primary" : "secondary"}`}
          aria-current={item.id === schedule.id ? "page" : undefined}>{item.name}</Link>
      )}</nav>
      <div className="row">
        <Link className="button secondary" href={`${scheduleUrl}&year=${year - 1}`}>{year - 1}</Link>
        <h2>{year}</h2>
        <Link className="button secondary" href={`${scheduleUrl}&year=${year + 1}`}>{year + 1}</Link>
      </div>
      {editable && <details>
        <summary>Schedule settings</summary>
        <div className="stack" key={`${schedule.id}-${schedule.version}`}>
          <ShiftSettings schedule={schedule} canRestrict={!schedule.owner_id || schedule.owner_id === account.id || account.admin}/>
          <ShiftScheduleRemoval schedule={schedule}/>
        </div>
      </details>}
      {days.error || people.error || conflicts.error ? <Notice text="The shift roster could not be loaded."/> :
        <ShiftRoster key={`${schedule.id}-${year}-${schedule.version}`} schedule={schedule} year={year}
          initial={roster} people={people.data as ShiftPerson[]} conflicts={conflicts.data} editable={editable}/>}
    </div>
  </>;
}
