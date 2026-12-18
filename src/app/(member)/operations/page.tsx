import { member } from "@/server/access";
import { submitVolunteer } from "@/features/operations/actions";
import { Empty,Field,Heading,Notice } from "@/components/ui/controls";

export default async function Volunteer({searchParams}:{searchParams:Promise<{notice?:string}>}) {
  const {db,account}=await member();
  const {data}=await db.from("volunteer_entries").select("id,activity,activity_date,minutes,status").eq("member_id",account.id).order("activity_date",{ascending:false}).limit(100);
  return <><Heading title="Volunteer hours"/><div className="stack"><Notice text={(await searchParams).notice}/>
    <form className="card panel stack" action={submitVolunteer}><h2>Log volunteer time</h2>
      <Field label="Activity"><input name="activity" required maxLength={160}/></Field>
      <Field label="Activity date"><input name="date" type="date" required/></Field>
      <Field label="Minutes"><input name="minutes" type="number" min="1" max="1440" required/></Field>
      <button className="button primary">Submit for review</button>
    </form>
    <section className="card panel stack"><h2>My entries</h2>{!data?.length&&<Empty>No volunteer hours logged.</Empty>}
      {data?.map((row)=><div className="row" key={row.id}><strong>{row.activity}</strong><span>{row.activity_date} · {row.minutes} min</span><span className="badge">{row.status}</span></div>)}
    </section>
  </div></>;
}
