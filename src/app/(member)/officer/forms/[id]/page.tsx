import { notFound } from "next/navigation";
import { officer } from "@/server/access";
import { chapterDate } from "@/server/data";
import { Empty,Heading } from "@/components/ui/controls";
import { definitionSchema } from "@/features/forms/schema";
import { z } from "zod";

export default async function Responses({params}:{params:Promise<{id:string}>}) {
  const {db}=await officer();
  const {id}=await params;
  const [campaign,responses]=await Promise.all([
    db.from("form_campaigns").select("title,form_versions!inner(schema_json)").eq("id",id).maybeSingle(),
    db.from("form_responses").select("id,answers_json,submitted_at,members(display_name)").eq("campaign_id",id).eq("status","submitted").order("submitted_at",{ascending:false}).limit(150),
  ]);
  if(!campaign.data) notFound();
  const definition=definitionSchema.safeParse((campaign.data.form_versions as unknown as {schema_json:unknown}).schema_json);
  return <>
    <Heading title={campaign.data.title} description="Submitted responses" action={<a className="button secondary" href={`/api/reports?form=${id}`}>Download CSV</a>}/>
    <div className="stack">{!responses.data?.length&&<Empty>No submitted responses.</Empty>}
      {responses.data?.map((row)=><article className="card panel stack" key={row.id}>
        <h2>{(row.members as unknown as {display_name:string}|null)?.display_name??"Chapter member"}</h2>
        <p className="muted">{chapterDate(row.submitted_at)}</p>
        <dl className="stack">{definition.success&&definition.data.fields.filter((field)=>Object.hasOwn(row.answers_json,field.id)).map((field)=>
          <div key={field.id}><dt><strong>{field.label}</strong></dt><dd>{field.kind==="file"&&z.uuid().safeParse(row.answers_json[field.id]).success
            ? <a className="button secondary" href={`/api/files/${row.answers_json[field.id]}`}>Download attachment</a> : String(row.answers_json[field.id])}</dd></div>)}</dl>
      </article>)}
    </div>
  </>;
}
