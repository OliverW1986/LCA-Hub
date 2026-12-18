import Link from "next/link";
import { member } from "@/server/access";
import { chapterDate } from "@/server/data";
import { Empty, Heading } from "@/components/ui/controls";

export default async function Forms() {
  const {db,account}=await member();
  const [campaigns,responses]=await Promise.all([
    db.from("form_campaigns").select("id,title,due_at,opens_at").lte("opens_at",new Date().toISOString()).order("opens_at",{ascending:false}).limit(100),
    db.from("form_responses").select("campaign_id,status").eq("member_id",account.id),
  ]);
  const states=new Map(responses.data?.map((row)=>[row.campaign_id,row.status]));
  return <><Heading title="Chapter forms"/><div className="stack">
    {!campaigns.data?.length&&<Empty>No forms are available.</Empty>}
    {campaigns.data?.map((row)=><Link key={row.id} href={`/forms/${row.id}`} className="card panel stack"><h2>{row.title}</h2><span className="muted">{states.get(row.id)==="submitted"?"Submitted":row.due_at?`Due ${chapterDate(row.due_at)}`:"Open"}</span></Link>)}
  </div></>;
}
