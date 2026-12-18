"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Field, Notice } from "@/components/ui/controls";
import { saveShiftDays } from "./actions";
import { roleCoverage, shiftCoverage, shiftDateLabel, shiftDates, type ShiftDay, type ShiftPerson, type ShiftSchedule } from "./model";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Assignees({ people, selected, label, onChange }: {
  people: ShiftPerson[];
  selected: string[];
  label: string;
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  return <>
    <div>{selected.map((id) => {
      const person = people.find((candidate) => candidate.id === id);
      return <button key={id} type="button" className="badge shift-assignee"
        aria-label={`Remove ${person?.display_name ?? "inactive member"} from ${label}`}
        onClick={() => onChange(selected.filter((other) => other !== id))}>
        {person?.display_name ?? "Inactive member"} ×
      </button>;
    })}</div>
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Assign {label}</summary>
      {open && <>
      <input type="search" aria-label={`Find ${label} assignees`} placeholder="Find a member" value={search}
        onChange={(event) => setSearch(event.target.value)}/>
      <div className="shift-picker">
        {people.filter((person) => person.display_name.toLowerCase().includes(search.trim().toLowerCase())).map((person) =>
          <label key={person.id} className="check">
            <input type="checkbox" checked={selected.includes(person.id)}
              onChange={(event) => onChange(event.target.checked ? [...selected, person.id] : selected.filter((id) => id !== person.id))}/>
            {person.display_name}{!person.has_phone && " (no phone)"}
          </label>
        )}
      </div>
      </>}
    </details>
  </>;
}

export function ShiftRoster({ schedule, initial, people, year, editable, conflicts }: {
  schedule: ShiftSchedule; initial: ShiftDay[]; people: ShiftPerson[]; year: number; editable: boolean; conflicts: { day: string; member_id: string }[];
}) {
  const [rows, setRows] = useState(initial);
  const [dirty, setDirty] = useState(new Set<string>());
  const [removed, setRemoved] = useState(new Set<string>());
  const [overview, setOverview] = useState(!editable);
  const [version, setVersion] = useState(schedule.version);
  const [selectedDays, setSelectedDays] = useState(new Set<string>());
  const [bulkRole, setBulkRole] = useState(0);
  const [bulkPeople, setBulkPeople] = useState<string[]>([]);
  const [openOnly, setOpenOnly] = useState(false);
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();
  const otherShifts = new Set(conflicts.map((conflict) => `${conflict.day}/${conflict.member_id}`));
  const active = new Set(people.map((person) => person.id));
  const reachable = new Set(people.filter((person) => person.has_phone).map((person) => person.id));

  function update(row: ShiftDay) {
    setRows((current) => current.map((item) => item.day === row.day ? row : item));
    setDirty((current) => new Set([...current, row.day]));
  }

  function addDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const start = String(form.get("start") ?? "");
    const end = String(form.get("end") || start);
    const selected = form.getAll("weekday").map(Number);
    const dates = shiftDates(start, end, start === end ? weekdays.map((_, index) => index) : selected);
    const added = dates.filter((day) => !rows.some((row) => row.day === day) && day.startsWith(`${year}-`));
    if (!added.length) {
      setNotice("No new dates matched your selection.");
      return;
    }
    const newRows: ShiftDay[] = added.map((day) => ({
      day, status: "draft", required: schedule.roles.map(() => null), members: schedule.roles.map(() => []),
    }));
    setRows((current) => [...current, ...newRows].sort((a, b) => a.day.localeCompare(b.day)));
    setDirty((current) => new Set([...current, ...added]));
    setOpenOnly(false);
    setNotice("");
  }

  function assignToSelectedDays() {
    const affected = rows.filter((row) => selectedDays.has(row.day) && !removed.has(row.day) && row.status !== "not_needed");
    setRows((current) => current.map((row) => affected.includes(row) ? {
      ...row,
      members: row.members.map((ids, index) => index === bulkRole ? [...new Set([...ids, ...bulkPeople])] : ids),
    } : row));
    setDirty((current) => new Set([...current, ...affected.map((row) => row.day)]));
    setNotice("");
  }

  function removeDate(day: string) {
    setRemoved((current) => new Set([...current, day]));
    setSelectedDays((current) => new Set([...current].filter((selected) => selected !== day)));
  }

  function save(publish: boolean, reset = false) {
    const changes = reset ? [] : rows.filter((row) => dirty.has(row.day) && !removed.has(row.day)).map((row): ShiftDay => ({
      ...row,
      status: publish && row.status === "draft" ? "published" : row.status,
      members: row.members.map((ids) => row.status === "not_needed" ? [] : ids.filter((id) => active.has(id))),
    }));
    startTransition(async () => {
      const result = await saveShiftDays(schedule.id, version, {
        days: changes, removed: reset ? [] : [...removed], reset,
      });
      if (result.error) {
        setNotice(result.error);
        return;
      }
      const saved = new Map(changes.map((row) => [row.day, row]));
      setRows((current) => reset ? [] : current.filter((row) => !removed.has(row.day)).map((row) => saved.get(row.day) ?? row));
      if (reset) setSelectedDays(new Set());
      setVersion(result.version!);
      setDirty(new Set());
      setRemoved(new Set());
      setNotice(reset ? "All dates removed from this schedule." : "Roster saved.");
    });
  }

  const visible = rows.filter((row) => !removed.has(row.day) &&
    (!openOnly || roleCoverage(row, schedule.roles, active).some((role) => role.open > 0)));
  const months = Map.groupBy(visible, (row) => row.day.slice(0, 7));

  return <section className="stack" aria-label="Shift roster">
    {!editable && <Notice text="Only this schedule’s owner and administrators can edit this roster."/>}
    <fieldset disabled={pending} className="stack shift-roster-controls">
      {editable && <form onSubmit={addDates} className="card panel stack">
        <div className="row">
          <Field label="First date"><input required name="start" type="date" min={`${year}-01-01`} max={`${year}-12-31`}/></Field>
          <Field label="Last date (optional)"><input name="end" type="date" min={`${year}-01-01`} max={`${year}-12-31`}/></Field>
        </div>
        <div className="row">{weekdays.map((day, index) =>
          <label className="check" key={day}><input type="checkbox" name="weekday" value={index} defaultChecked/>{day}</label>
        )}</div>
        <button type="submit" className="button secondary">Add dates</button>
      </form>}
      {editable && !overview && rows.some((row) => row.status !== "not_needed" && !removed.has(row.day)) && <details className="card panel">
        <summary>Assign members across selected dates</summary>
        <div className="stack">
          <Field label="Role to assign"><select value={bulkRole} onChange={(event) => setBulkRole(Number(event.target.value))}>
            {schedule.roles.map((role, index) => <option key={index} value={index}>{role.label}</option>)}
          </select></Field>
          <Assignees people={people} selected={bulkPeople} label={schedule.roles[bulkRole].label} onChange={setBulkPeople}/>
          <button type="button" className="button secondary" disabled={!selectedDays.size || !bulkPeople.length} onClick={assignToSelectedDays}>
            Add to selected dates ({selectedDays.size})
          </button>
        </div>
      </details>}
      <div className="row card shift-roster-toolbar">
        {editable && <div className="row" aria-label="Roster view" role="group">
          <button type="button" className={`button ${overview ? "secondary" : "primary"}`} aria-pressed={!overview}
            onClick={() => setOverview(false)}>Assignments</button>
          <button type="button" className={`button ${overview ? "primary" : "secondary"}`} aria-pressed={overview}
            onClick={() => setOverview(true)}>Coverage table</button>
        </div>}
        <label className="check"><input type="checkbox" checked={openOnly} onChange={(event) => setOpenOnly(event.target.checked)}/> Needs coverage only</label>
        {editable && <>
          <button className="button secondary" disabled={!dirty.size && !removed.size} onClick={() => save(false)}>Save changes</button>
          <button className="button primary" disabled={!dirty.size && !removed.size} onClick={() => save(true)}>Save and publish changes</button>
        </>}
      </div>
      <div role="status"><Notice text={notice}/></div>
      {removed.size > 0 && <div className="card panel stack">
        <p>Dates to remove when you save</p>
        <div className="row">{[...removed].sort().map((day) => <button key={day} type="button" className="button secondary"
          onClick={() => setRemoved((current) => new Set([...current].filter((date) => date !== day)))}>
          Undo removal of {shiftDateLabel.format(new Date(day))}
        </button>)}</div>
      </div>}
      {!visible.length && <p className="muted">{openOnly ? "No shifts need coverage." : "No shifts scheduled for this year."}</p>}
      {[...months].map(([month, days]) => <div key={month} className="card panel stack">
        <h2>{new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(month + "-01"))}</h2>
        <div className="shift-table-wrap">
          <table className={`shift-table${overview ? " shift-coverage-table" : ""}`}>
            <thead><tr><th scope="col">Date</th>{schedule.roles.map((role, index) => <th scope="col" key={index}>{role.label}</th>)}<th scope="col">Coverage</th></tr></thead>
            <tbody>{days.map((row) => {
              const assignees = row.members.flat().filter((id) => active.has(id));
              const noPhone = schedule.show_home && assignees.some((id) => !reachable.has(id));
              const overlap = assignees.some((id) => otherShifts.has(`${row.day}/${id}`));
              const repeated = new Set(assignees).size < assignees.length;
              return <tr key={row.day}>
                <th scope="row"><div className="row"><label className="check">
                  {editable && !overview && row.status !== "not_needed" && <input type="checkbox" checked={selectedDays.has(row.day)}
                    aria-label={`Select ${row.day} for bulk assignment`}
                    onChange={(event) => setSelectedDays((current) => {
                      const next = new Set(current);
                      if (event.target.checked) next.add(row.day);
                      else next.delete(row.day);
                      return next;
                    })}/>}
                  {shiftDateLabel.format(new Date(row.day))}
                </label>
                  {editable && <button type="button" className="button secondary shift-remove-date"
                    aria-label={`Remove date ${row.day}`} onClick={() => removeDate(row.day)}>Remove</button>}
                </div></th>
                {overview ? roleCoverage(row, schedule.roles, active).map((role) => <td key={role.role}>
                  {role.required > 0 ? <>
                    <span>{role.assigned} assigned / {role.required} required</span>
                    {role.open > 0 && <strong className="shift-open-count">{role.open} open</strong>}
                  </> : role.assigned > 0 ? `${role.assigned} assigned / 0 required` : "Not required"}
                </td>) : schedule.roles.map((role, index) => <td key={index}>
                  <span className="shift-mobile-role">{role.label}</span>
                  {row.status === "not_needed" ? "—" : <>
                    <Assignees people={people} selected={row.members[index]} label={role.label}
                      onChange={(ids) => update({ ...row, members: row.members.map((list, position) => index === position ? ids : list) })}/>
                    <label className="field">Required
                      <input type="number" min={0} max={10} aria-label={`${role.label} required on ${row.day}`}
                        placeholder={String(role.required)} value={row.required[index] ?? ""}
                        onChange={(event) => {
                          const value = event.target.value;
                          if (value && (!Number.isInteger(Number(value)) || Number(value) < 0 || Number(value) > 10)) return;
                          update({ ...row, required: row.required.map((required, position) => index === position ? (value ? Number(value) : null) : required) });
                        }}/>
                    </label>
                  </>}
                </td>)}
                <td>
                  <strong>{shiftCoverage(row, schedule.roles, active)}</strong>
                  {overview ? <p className="muted">{row.status === "draft" ? "Draft" : row.status === "published" ? "Published" : ""}</p> :
                    <select aria-label={`Status on ${row.day}`} value={row.status}
                    onChange={(event) => update({ ...row, status: event.target.value as ShiftDay["status"] })}>
                    <option value="draft">Draft</option><option value="published">Published</option><option value="not_needed">No shift needed</option>
                  </select>}
                  {!overview && row.status !== "not_needed" && <>
                    {noPhone && <p className="muted">Missing phone number</p>}
                    {overlap && <p className="muted">An assignee has another shift at this time</p>}
                    {repeated && <p className="muted">One person covers multiple roles</p>}
                  </>}
                </td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </div>)}
      {editable && <details className="card panel">
        <summary>Reset schedule dates</summary>
        <p>Remove all dates and assignments for {schedule.name}, including dates in other years.</p>
        <button type="button" className="button secondary" onClick={() => {
          if (window.confirm(`Delete every date and assignment for ${schedule.name}, across all years? Unsaved roster edits will also be discarded.`)) {
            save(false, true);
          }
        }}>Delete all dates</button>
      </details>}
    </fieldset>
  </section>;
}
