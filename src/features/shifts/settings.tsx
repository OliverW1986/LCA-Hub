"use client";

import { useActionState, useState } from "react";
import { Field, Notice } from "@/components/ui/controls";
import { deleteShiftSchedule, saveShiftSettings } from "./actions";
import { defaultReminder, type ShiftSchedule } from "./model";

export function ShiftSettings({ schedule, canRestrict = true }: { schedule?: ShiftSchedule; canRestrict?: boolean }) {
  const [count, setCount] = useState(schedule?.roles.length ?? 1);
  const [reminders, setReminders] = useState(schedule ? !!schedule.reminder_time : true);
  const [notice, action, pending] = useActionState((_previous: string, form: FormData) => saveShiftSettings(form), "");
  return <form action={action} className="card panel stack">
    <h2>{schedule ? "Schedule settings" : "New shift schedule"}</h2>
    <Notice text={notice}/>
    {schedule && <><input type="hidden" name="id" value={schedule.id}/><input type="hidden" name="version" value={schedule.version}/></>}
    <Field label="Schedule name"><input name="name" required maxLength={80} defaultValue={schedule?.name}/></Field>
    <fieldset className="stack">
      <legend>Role columns</legend>
      {Array.from({ length: count }, (_, index) => <div className="row" key={index}>
        <Field label={`Role ${index + 1}`}><input name="role" required maxLength={40} defaultValue={schedule?.roles[index]?.label}/></Field>
        <Field label="Required per shift"><input name="required" required type="number" min={0} max={10} defaultValue={schedule?.roles[index]?.required ?? 1}/></Field>
      </div>)}
      <div className="row">
        {count < 8 && <button type="button" className="button secondary" onClick={() => setCount(count + 1)}>Add role</button>}
        {count > 1 && <button type="button" className="button secondary" onClick={() => setCount(count - 1)}>Remove last role</button>}
      </div>
    </fieldset>
    <div className="row">
      <Field label="Start time (Central)"><input name="starts" type="time" required defaultValue={schedule?.starts.slice(0, 5) ?? "17:00"}/></Field>
      <Field label="End time (Central)"><input name="ends" type="time" required defaultValue={schedule?.ends.slice(0, 5) ?? "17:00"}/></Field>
    </div>
    <label className="check"><input name="nextDay" type="checkbox" defaultChecked={schedule?.next_day ?? true}/> End the following day</label>
    <label className="check"><input name="showHome" type="checkbox" defaultChecked={schedule?.show_home}/> Show on-duty contacts on the member home page</label>
    {canRestrict ? <label className="check"><input name="shared" type="checkbox" defaultChecked={schedule?.shared ?? true}/> Allow all officers to edit this schedule</label> : <input type="hidden" name="shared" value="true"/>}
    <label className="check"><input name="reminders" type="checkbox" checked={reminders} onChange={(event) => setReminders(event.target.checked)}/> Send a reminder on the start date</label>
    <div hidden={!reminders}>
      <Field label="Reminder time (Central)"><input name="reminderTime" type="time" required={reminders} defaultValue={schedule?.reminder_time?.slice(0, 5) ?? "09:00"}/></Field>
      <Field label="Reminder message"><textarea name="reminderText" required={reminders} maxLength={240} defaultValue={schedule?.reminder_text ?? defaultReminder}/></Field>
      <p className="muted">Use {"{schedule}"}, {"{roles}"} and {"{start}"} to include shift details.</p>
    </div>
    <button className="button primary" disabled={pending}>Save settings</button>
  </form>;
}

export function ShiftScheduleRemoval({ schedule }: { schedule: ShiftSchedule }) {
  const [notice, action, pending] = useActionState(
    () => deleteShiftSchedule(schedule.id, schedule.version), "",
  );
  return <form action={action} className="card panel stack" onSubmit={(event) => {
    if (!window.confirm(`Permanently delete ${schedule.name} and all its dates, assignments, and reminder settings?`)) {
      event.preventDefault();
    }
  }}>
    <p>Delete this schedule and all of its dates and assignments.</p>
    <Notice text={notice}/>
    <button className="button secondary" disabled={pending}>Delete schedule</button>
  </form>;
}
