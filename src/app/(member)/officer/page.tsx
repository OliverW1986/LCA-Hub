import Link from "next/link";
import { officer } from "@/server/access";
import { chapterDate } from "@/server/data";
import { Empty, Heading, Notice } from "@/components/ui/controls";

const tools = [
  ["/officer/announcements/new","New announcement","Write and schedule a chapter announcement."],
  ["/officer/operations","Chapter operations","Events, attendance, duty schedules, and volunteer hours."],
  ["/officer/shifts","Shift schedules","Assign shift crews, check coverage, and set reminders."],
  ["/officer/forms","Forms","Build a form, assign it, and review responses."],
  ["/officer/tables","Configurable tables","Create tables and manage editing access."],
  ["/officer/workspaces","Workspaces","Customize your officer dashboard and reminders."],
  ["/officer/integrations","Google Workspace","Preview migrations and export authorized data."],
];

export default async function Officer({ searchParams }: { searchParams: Promise<{ notice?:string }> }) {
  const { db } = await officer();
  const news = await db.from("announcements").select("id,title,status,publish_at").order("created_at",{ascending:false}).limit(30);
  return <>
    <Heading title="Officer Dashboard" description="Manage the chapter’s work and communications."/>
    <div className="stack"><Notice text={(await searchParams).notice}/>
      <div className="columns">{tools.map(([href,title,description]) => <Link className="card panel stack" href={href} key={href}><h2>{title}</h2><p className="muted">{description}</p></Link>)}</div>
      <section className="card panel stack"><h2>Recent announcements</h2>
        {news.error && <Notice text="Announcements could not be loaded."/>}
        {!news.data?.length && !news.error && <Empty>No announcements yet.</Empty>}
        {news.data?.map((item)=><Link className="row" key={item.id} href={`/officer/announcements/${item.id}`}><strong>{item.title}</strong> <span className="badge">{item.status}</span> <span className="muted">{chapterDate(item.publish_at)}</span></Link>)}
      </section>
    </div>
  </>;
}
