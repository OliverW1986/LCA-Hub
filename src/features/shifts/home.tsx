"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { HomeShift } from "./model";

const time = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

export function HomeShifts({ shifts, loadedAt }: { shifts: HomeShift[]; loadedAt: string }) {
  const router = useRouter();
  const [checkedAt, setCheckedAt] = useState(Date.parse(loadedAt));
  const now = Math.max(checkedAt, Date.parse(loadedAt));
  const active = shifts.filter((shift) => Date.parse(shift.starts_at) <= now && now < Date.parse(shift.ends_at) && shift.contacts);
  const upcoming = shifts.filter((shift) => Date.parse(shift.starts_at) > now);

  useEffect(() => {
    const deadlines = shifts.flatMap((shift) => [Date.parse(shift.starts_at), Date.parse(shift.ends_at)])
      .filter((deadline) => deadline > Date.parse(loadedAt));
    const refresh = () => {
      setCheckedAt(Date.now());
      router.refresh();
    };
    const when = Math.min(...deadlines);
    const timer = Number.isFinite(when) ? window.setTimeout(refresh, Math.min(when - Date.now(), 2147483647)) : undefined;
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    const interval = window.setInterval(onVisible, 60000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [shifts, loadedAt, router]);

  return <section className="card section-card stack" aria-label="On-duty contacts">
    <h2>On-duty contacts</h2>
    {!active.length && <p className="muted">No crew is on duty right now.</p>}
    {active.map((shift) => <div className="stack" key={shift.id}>
      <h3>{shift.name}</h3>
      <p className="muted">On duty until {time.format(new Date(shift.ends_at))} Central</p>
      {!shift.contacts?.length && <p>No one has been assigned yet.</p>}
      {[...Map.groupBy(shift.contacts ?? [], (person) => person.role)].map(([role, contacts]) =>
        <div key={role}><strong>{role}</strong><ul className="clean-list">{contacts.map((person, index) =>
          <li className="row" key={index}>{person.name}{person.phone
            ? <a href={`tel:${person.phone}`}>{person.phone}</a>
            : <span className="muted">No phone number</span>}
          </li>
        )}</ul></div>
      )}
    </div>)}
    {upcoming.map((shift) => <p key={shift.id} className="muted">Next {shift.name} shift at {time.format(new Date(shift.starts_at))} Central</p>)}
  </section>;
}
