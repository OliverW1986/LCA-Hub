import Link from "next/link";
import { member } from "@/server/access";
import { chapterDate } from "@/server/data";
import { markRead } from "@/features/operations/actions";
import { Empty,Heading } from "@/components/ui/controls";

export default async function Notifications() {
  const {db}=await member();
  const {data}=await db.from("notifications").select("id,title,href,created_at,read_at").order("created_at",{ascending:false}).limit(100);
  return <><Heading title="Notifications" action={<div className="row"><Link className="button secondary" href="/shifts">My shifts</Link>{data?.some((row)=>!row.read_at)?<form action={markRead}><button className="button secondary">Mark all read</button></form>:null}</div>}/>
    <div className="stack">{!data?.length&&<Empty>Your inbox is empty.</Empty>}
      {data?.map((row)=><Link className="card panel row" key={row.id} href={row.href}><strong className="flex-1">{row.title}</strong><time className="muted">{chapterDate(row.created_at)}</time>{!row.read_at&&<span className="badge">New</span>}</Link>)}
    </div></>;
}
