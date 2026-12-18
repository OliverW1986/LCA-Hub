import { notFound } from "next/navigation";
import Link from "next/link";
import { member } from "@/server/access";
import { chapterDate } from "@/server/data";
import { RichText } from "@/features/communications/rich-text";
import { Heading } from "@/components/ui/controls";

export default async function Announcement({ params }: { params: Promise<{ id:string }> }) {
  const { db,account } = await member();
  const { id } = await params;
  const { data } = await db.from("announcements").select("id,title,body_doc,publish_at,announcement_files(files(id,filename,mime_type)),announcement_forms(form_campaigns(id,title))").eq("id",id).maybeSingle();
  if (!data) notFound();
  const files = data.announcement_files as unknown as { files:{ id:string; filename:string; mime_type:string }|null }[];
  const forms = data.announcement_forms as unknown as { form_campaigns:{ id:string;title:string }|null }[];
  return <>
    <Heading title={data.title} description={chapterDate(data.publish_at)} action={account.officer ? <Link className="button secondary" href={`/officer/announcements/${id}`}>Edit</Link> : undefined}/>
    <article className="card panel stack">
      <RichText doc={data.body_doc}/>
      {files.map(({ files:f }) => f && <div className="stack" key={f.id}>
        {f.mime_type.startsWith("image/") && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="file-image" src={`/api/files/${f.id}?inline=1`} alt={f.filename}/>
        )}
        <a className="button secondary" href={`/api/files/${f.id}`}>Download {f.filename}</a>
      </div>)}
      {forms.map(({ form_campaigns: form }) => form && <Link className="button secondary" href={`/forms/${form.id}`} key={form.id}>{form.title}</Link>)}
    </article>
  </>;
}
