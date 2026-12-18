import Link from "next/link";
import { officer } from "@/server/access";
import { Field, Heading, Notice, Empty } from "@/components/ui/controls";
import { ChapterTime } from "@/components/ui/chapter-time";
import { Builder } from "@/features/forms/builder";
import { definitionSchema } from "@/features/forms/schema";
import { publishForm } from "@/features/forms/actions";

export default async function ManageForms({searchParams}:{searchParams:Promise<{notice?:string;revise?:string}>}) {
  const {db}=await officer();
  const {notice,revise}=await searchParams;
  const [audiences,members,news,templates,campaigns,form,version]=await Promise.all([
    db.from("audiences").select("id,name").order("name"),
    db.from("members").select("id,display_name").eq("status","active").order("display_name"),
    db.from("announcements").select("id,title").order("created_at",{ascending:false}).limit(50),
    db.from("form_templates").select("id,title,schema_json").order("title"),
    db.from("form_campaigns").select("id,title,opens_at,due_at,form_versions(form_id,version)").order("opens_at",{ascending:false}).limit(80),
    revise?db.from("forms").select("id,title").eq("id",revise).maybeSingle():Promise.resolve({data:null}),
    revise?db.from("form_versions").select("schema_json").eq("form_id",revise).order("version",{ascending:false}).limit(1).maybeSingle():Promise.resolve({data:null}),
  ]);
  const previous=definitionSchema.safeParse(version.data?.schema_json);
  const presets=(templates.data??[]).flatMap((item)=>{
    const parsed=definitionSchema.safeParse(item.schema_json);
    return parsed.success?[{id:item.id,title:item.title,definition:parsed.data}]:[];
  });
  return <>
    <Heading title="Forms" description="Publish, reuse, and review chapter forms."/>
    <div className="stack">
      <Notice text={notice}/>
      <section className="card panel stack"><h2>Published forms</h2>
        {!campaigns.data?.length&&<Empty>No forms published.</Empty>}
        {campaigns.data?.map((item)=>{
          const version=item.form_versions as unknown as {form_id:string;version:number};
          return <div className="row" key={item.id}><strong>{item.title}</strong><span className="badge">Version {version?.version}</span>
            <Link className="button secondary" href={`/officer/forms/${item.id}`}>Responses</Link>
            {version&&<Link className="button secondary" href={`/officer/forms?revise=${version.form_id}#builder`}>New revision</Link>}
          </div>;
        })}
      </section>
      <form className="card panel stack" action={publishForm} id="builder">
        <h2>{form.data?"Publish a new revision":"Build a form"}</h2>
        {form.data&&<input type="hidden" name="formId" value={form.data.id}/>}
        <Field label="Title"><input name="title" defaultValue={form.data?.title} required maxLength={160}/></Field>
        <Builder key={form.data?.id??"new"} initial={previous.success?previous.data:undefined} templates={presets}/>
        <div className="columns"><ChapterTime label="Open at" name="opens"/><ChapterTime label="Deadline" name="due"/></div>
        <Field label="Audience"><select name="audience" required>{audiences.data?.map(({id,name})=><option key={id} value={id}>{name}</option>)}</select></Field>
        <Field label="Link from announcement"><select name="announcement"><option value="">None</option>{news.data?.map(({id,title})=><option key={id} value={id}>{title}</option>)}</select></Field>
        <details><summary>Assign to specific members</summary><fieldset><legend>Assignees</legend>
          {members.data?.map(({id,display_name})=><label key={id} className="check"><input name="members" type="checkbox" value={id}/>{display_name}</label>)}
        </fieldset></details>
        <div className="row"><button name="mode" value="publish" className="button primary">Publish form</button><button name="mode" value="template" className="button secondary">Save as template</button></div>
      </form>
    </div>
  </>;
}
