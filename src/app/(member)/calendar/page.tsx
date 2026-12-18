import { member } from "@/server/access";
import { chapterDate } from "@/server/data";
import { registerEvent } from "@/features/operations/actions";
import { Empty, Heading, Notice } from "@/components/ui/controls";

export default async function Calendar({ searchParams }: { searchParams: Promise<{ notice?: string; past?: string }> }) {
  const { db,account } = await member();
  const { notice,past } = await searchParams;
  const now = new Date().toISOString();
  const base = db.from("events").select("id,title,location,description,kind,starts_at,ends_at,capacity,registration_closes_at");
  const [events, registrations] = await Promise.all([
    (past ? base.lt("ends_at",now) : base.gte("ends_at",now)).order("starts_at",{ascending:!past}).limit(100),
    db.from("event_registrations").select("event_id").eq("member_id",account.id),
  ]);
  if (events.error || registrations.error) throw new Error("Calendar unavailable");
  const registered=new Set(registrations.data?.map(({ event_id }) => event_id));
  return <>
    <Heading title="Calendar" description="Chapter meetings, service, and events." action={<a className="button secondary" href={past?"/calendar":"/calendar?past=1"}>{past?"Upcoming events":"Past events"}</a>}/>
    <div className="stack"><Notice text={notice} />
      {!events.data?.length && <Empty>No events to show.</Empty>}
      {events.data?.map((event) => <article className="card panel stack" key={event.id} id={event.id}>
        <span className="badge">{event.kind}</span><h2>{event.title}</h2>
        <p className="muted">{chapterDate(event.starts_at)} – {chapterDate(event.ends_at,{ hour:"numeric",minute:"2-digit" })}{event.location && ` · ${event.location}`}</p>
        {event.description && <p className="whitespace-pre-wrap">{event.description}</p>}
        {event.registration_closes_at && event.registration_closes_at > now
          ? <form action={registerEvent}><input type="hidden" name="id" value={event.id}/><button className="button secondary" name="register" value={String(!registered.has(event.id))}>{registered.has(event.id)?"Cancel registration":"Register"}</button></form>
          : registered.has(event.id) && <span className="badge">Registered</span>}
      </article>)}
    </div>
  </>;
}
