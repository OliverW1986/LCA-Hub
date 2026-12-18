import { HomeShifts } from "@/features/shifts/home";
import type { HomeShift } from "@/features/shifts/model";
import { member } from "@/server/access";
import { Dashboard } from "@/features/operations/dashboard";

export default async function Home() {
  const { db, account } = await member();
  const now = new Date().toISOString();
  const [news, events, tasks, members, shifts] = await Promise.all([
    db.from("announcements").select("id,title,body_doc,publish_at").eq("status","scheduled").lte("publish_at",now).order("publish_at",{ ascending:false }).limit(4),
    db.from("events").select("id,title,starts_at,location,kind",{ count:"exact" }).gte("starts_at",now).order("starts_at").limit(3),
    db.from("task_assignments").select("task_id,due_at,tasks!inner(title)",{ count:"exact" }).eq("member_id",account.id).is("completed_at",null).order("due_at").limit(3),
    db.from("members").select("id",{ count:"exact",head:true }).eq("listed",true).eq("status","active"),
    db.rpc("chapter_home_shifts"),
  ]);
  if ([news, events, tasks, members].some((result) => result.error)) throw new Error("Chapter dashboard is unavailable");
  const work = (tasks.data ?? []).map((row) => ({ id: row.task_id, due_at: row.due_at, title: (row.tasks as unknown as { title: string }).title }));
  return <Dashboard name={account.display_name} announcements={news.data ?? []} events={events.data ?? []} tasks={work} taskCount={tasks.count ?? 0} eventCount={events.count ?? 0} memberCount={members.count ?? 0} onDuty={shifts.error
    ? <p className="card panel">On-duty contacts are temporarily unavailable.</p>
    : <HomeShifts shifts={shifts.data as HomeShift[]} loadedAt={now}/>}/>;
}
