import { notFound } from "next/navigation";
import Link from "next/link";
import { officer } from "@/server/access";
import { centralInput } from "@/server/chapter-time";
import { Editor } from "@/features/communications/editor";
import { publishAnnouncement } from "@/features/operations/actions";
import { Field, Heading, Notice } from "@/components/ui/controls";
import { ChapterTime } from "@/components/ui/chapter-time";
import { Upload } from "@/components/ui/upload";

export default async function EditAnnouncement({ params,searchParams }: { params: Promise<{id:string}>;searchParams:Promise<{notice?:string}> }) {
  const { db }=await officer();
  const { id }=await params;
  const [audiences,announcement]=await Promise.all([
    db.from("audiences").select("id,name").order("name"),
    id==="new"?Promise.resolve({data:null}):db.from("announcements").select("*").eq("id",id).maybeSingle(),
  ]);
  if (id!=="new"&&!announcement.data) notFound();
  const item=announcement.data;
  return <>
    <Heading title={item?"Edit announcement":"New announcement"} action={item?<Link className="button secondary" href={`/announcements/${id}`}>Open announcement</Link>:undefined}/>
    <div className="stack"><Notice text={(await searchParams).notice}/>
      <form className="card panel stack" action={publishAnnouncement}>
        {item&&<input type="hidden" name="id" value={id}/>}
        <Field label="Title"><input name="title" defaultValue={item?.title} required maxLength={160}/></Field>
        <Field label="Audience"><select name="audience" defaultValue={item?.audience_id} required>{audiences.data?.map((row)=><option value={row.id} key={row.id}>{row.name}</option>)}</select></Field>
        <Editor initial={item?.body_doc}/>
        <ChapterTime label="Publish at" name="publish" initial={item?centralInput(item.publish_at):undefined}/>
        <Field label="Status"><select name="status" defaultValue={item?.status??"draft"}><option value="draft">Draft</option><option value="scheduled">Publish or schedule</option>{item&&<option value="archived">Archived</option>}</select></Field>
        <button className="button primary">Save announcement</button>
      </form>
      {item&&<section className="card panel stack"><h2>Attachments</h2><Upload scope="announcement" id={id}/></section>}
    </div>
  </>;
}
