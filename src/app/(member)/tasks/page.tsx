import Link from "next/link";
import { member } from "@/server/access";
import { chapterDate } from "@/server/data";
import { completeTask } from "@/features/operations/actions";
import { Empty, Heading, Notice } from "@/components/ui/controls";

export default async function Tasks({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { db,account } = await member();
  const [tasks,campaigns,responses] = await Promise.all([
    db.from("task_assignments").select("task_id,due_at,completed_at,tasks!inner(title,description)").eq("member_id",account.id).order("due_at").limit(150),
    db.from("form_assignments").select("form_campaigns!inner(id,title,due_at)").eq("member_id",account.id).limit(100),
    db.from("form_responses").select("campaign_id").eq("member_id",account.id).eq("status","submitted"),
  ]);
  if ([tasks,campaigns,responses].some((result) => result.error)) throw new Error("Tasks unavailable");
  const submitted = new Set(responses.data?.map(({campaign_id}) => campaign_id));
  const outstanding = campaigns.data?.map(({form_campaigns}) => form_campaigns as unknown as { id:string; title:string; due_at:string|null })
    .filter(({id,due_at})=> !submitted.has(id) && (!due_at || due_at > new Date().toISOString())) ?? [];
  return <>
    <Heading title="My Tasks" description="Track your assigned duties and forms." action={<Link className="button secondary" href="/operations">Volunteer hours</Link>}/>
    <div className="stack"><Notice text={(await searchParams).notice}/>
      <section className="card panel stack"><h2>Assignments</h2>
        {!tasks.data?.length && <Empty>No tasks assigned.</Empty>}
        {tasks.data?.map((row) => {
          const task = row.tasks as unknown as { title:string; description:string };
          return <article className="task-summary" key={row.task_id}>
            <div className="flex-1"><h3>{task.title}</h3><p>{task.description}</p>{row.due_at && <p className="muted">Due {chapterDate(row.due_at)}</p>}</div>
            <form action={completeTask}><input type="hidden" name="id" value={row.task_id}/><button className="button secondary" name="completed" value={String(!row.completed_at)}>{row.completed_at?"Reopen":"Complete"}</button></form>
          </article>;
        })}
      </section>
      <section className="card panel stack"><h2>Assigned forms</h2>
        {!outstanding.length && <Empty>No incomplete assigned forms.</Empty>}
        {outstanding.map((item) => <Link className="row" key={item.id} href={`/forms/${item.id}`}><strong>{item.title}</strong>{item.due_at && <span className="muted">Due {chapterDate(item.due_at)}</span>}</Link>)}
        <Link className="button secondary" href="/forms">View available forms</Link>
      </section>
      <Link className="button secondary" href="/tables">View chapter tables</Link>
    </div>
  </>;
}
