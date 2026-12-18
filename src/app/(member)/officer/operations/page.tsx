import Link from "next/link";
import { officer } from "@/server/access";
import { chapterDate } from "@/server/data";
import { createAudience,createEvent,createTask,recordAttendance,reviewVolunteer,saveDuty } from "@/features/operations/actions";
import { Empty,Field,Heading,Notice } from "@/components/ui/controls";
import { ChapterTime } from "@/components/ui/chapter-time";

type Person={id:string;display_name:string};
function People({people}:{people:Person[]}){
  return <fieldset><legend>Members</legend>{people.map((person)=><label key={person.id} className="check"><input type="checkbox" name="members" value={person.id}/>{person.display_name}</label>)}</fieldset>;
}
function PersonSelect({people,initial}:{people:Person[];initial?:string}){
  return <Field label="Member"><select name="member" defaultValue={initial} required>{people.map((person)=><option value={person.id} key={person.id}>{person.display_name}</option>)}</select></Field>;
}
function Duty({people,duty}:{people:Person[];duty?:{id:string;title:string;member_id:string;next_local:string;interval_days:number;enabled:boolean}}){
  return <form action={saveDuty} className="card panel stack"><h2>{duty?"Edit duty schedule":"New recurring duty"}</h2>
    {duty&&<input type="hidden" name="id" value={duty.id}/>}
    <Field label="Duty"><input name="title" required maxLength={160} defaultValue={duty?.title}/></Field>
    <PersonSelect people={people} initial={duty?.member_id}/>
    <ChapterTime name="next" label="Next due date" required initial={duty?.next_local}/>
    <Field label="Repeat every this many days"><input type="number" name="interval" min="1" max="365" required defaultValue={duty?.interval_days??7}/></Field>
    <label className="check"><input type="checkbox" name="enabled" defaultChecked={duty?.enabled??true}/> Schedule active</label>
    <button className="button primary">Save schedule</button>
  </form>;
}

export default async function OfficerOperations({searchParams}:{searchParams:Promise<{notice?:string}>}){
  const {db}=await officer();
  const [members,audiences,events,volunteer,duties,attendance]=await Promise.all([
    db.from("members").select("id,display_name").eq("status","active").order("display_name"),
    db.from("audiences").select("id,name").order("name"),
    db.from("events").select("id,title,starts_at").lte("starts_at",new Date().toISOString()).order("starts_at",{ascending:false}).limit(60),
    db.from("volunteer_entries").select("id,activity,activity_date,minutes,members(display_name)").eq("status","pending").order("activity_date").limit(100),
    db.from("duty_schedules").select("id,title,member_id,next_local,interval_days,enabled").order("next_local").limit(50),
    db.from("attendance").select("status,recorded_at,events(title),members(display_name)").order("recorded_at",{ascending:false}).limit(30),
  ]);
  const people=members.data??[];
  return <><Heading title="Chapter operations" action={<Link href="/officer/shifts" className="button secondary">Shift schedules</Link>}/><div className="stack"><Notice text={(await searchParams).notice}/>
    <div className="columns">
      <form className="card panel stack" action={createEvent}><h2>New event</h2>
        <Field label="Title"><input name="title" required maxLength={160}/></Field>
        <Field label="Type"><select name="kind"><option>Event</option><option>Meeting</option><option>Service</option><option>Reminder</option></select></Field>
        <Field label="Location"><input name="location" maxLength={160}/></Field>
        <Field label="Description"><textarea name="description" maxLength={8000}/></Field>
        <Field label="Audience"><select name="audience" required>{audiences.data?.map((row)=><option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
        <ChapterTime label="Starts" name="start" required/><ChapterTime label="Ends" name="end" required/>
        <ChapterTime label="Registration closes (leave blank to disable registration)" name="close"/>
        <Field label="Maximum registrations"><input type="number" name="capacity" min="1"/></Field>
        <button className="button primary">Create event</button>
      </form>
      <section className="stack">
        <form className="card panel stack" action={createTask}><h2>Assign a task</h2>
          <Field label="Task"><input name="title" required maxLength={160}/></Field>
          <Field label="Instructions"><textarea name="description" maxLength={8000}/></Field>
          <ChapterTime label="Deadline" name="due"/>
          <details><summary>Select assignees</summary><People people={people}/></details>
          <button className="button primary">Assign task</button>
        </form>
        <form className="card panel stack" action={createAudience}><h2>New audience</h2>
          <Field label="Audience name"><input name="name" required maxLength={100}/></Field>
          <details><summary>Select audience members</summary><People people={people}/></details>
          <button className="button primary">Create audience</button>
        </form>
      </section>
    </div>
    <div className="columns">
      <form className="card panel stack" action={recordAttendance}><h2>Record attendance</h2>
        <Field label="Event"><select name="event" required>{events.data?.map((event)=><option key={event.id} value={event.id}>{event.title} · {chapterDate(event.starts_at)}</option>)}</select></Field>
        <PersonSelect people={people}/><Field label="Attendance"><select name="status"><option>present</option><option>absent</option><option>excused</option></select></Field>
        <button className="button primary" disabled={!events.data?.length}>Record attendance</button>
        <ul className="clean-list">{attendance.data?.map((row,i)=><li key={i}>{(row.members as unknown as {display_name:string}|null)?.display_name} · {(row.events as unknown as {title:string}|null)?.title} · {row.status}</li>)}</ul>
      </form>
      <section className="card panel stack"><h2>Volunteer hour approvals</h2>
        {!volunteer.data?.length&&<Empty>No entries awaiting review.</Empty>}
        {volunteer.data?.map((row)=><form className="stack" key={row.id} action={reviewVolunteer}>
          <input type="hidden" name="id" value={row.id}/><strong>{row.activity} · {row.minutes} min</strong><p className="muted">{(row.members as unknown as {display_name:string}|null)?.display_name} · {row.activity_date}</p>
          <div className="row"><button className="button primary" name="status" value="approved">Approve</button><button className="button secondary" name="status" value="declined">Decline</button></div>
        </form>)}
      </section>
    </div>
    <div className="columns"><Duty people={people}/>{duties.data?.map((duty)=><Duty key={duty.id} people={people} duty={duty}/>)}</div>
  </div></>;
}
