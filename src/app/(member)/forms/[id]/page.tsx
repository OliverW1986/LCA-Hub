import { notFound } from "next/navigation";
import { member } from "@/server/access";
import { chapterDate } from "@/server/data";
import { Heading,Notice } from "@/components/ui/controls";
import { ResponseForm } from "@/features/forms/response";
import { answersSchema,definitionSchema } from "@/features/forms/schema";

export default async function Campaign({params}:{params:Promise<{id:string}>}) {
  const {db,account}=await member();
  const {id}=await params;
  const [campaign,response]=await Promise.all([
    db.from("form_campaigns").select("id,title,opens_at,due_at,form_versions!inner(schema_json)").eq("id",id).maybeSingle(),
    db.from("form_responses").select("status,answers_json").eq("campaign_id",id).eq("member_id",account.id).maybeSingle(),
  ]);
  if(!campaign.data) notFound();
  const item=campaign.data;
  const definition=definitionSchema.safeParse((item.form_versions as unknown as {schema_json:unknown}).schema_json);
  const answers=answersSchema.safeParse(response.data?.answers_json??{});
  return <>
    <Heading title={item.title} description={item.due_at?`Due ${chapterDate(item.due_at)}`:undefined}/>
    {response.data?.status==="submitted"?<Notice text="Your response has been submitted."/>:
      item.opens_at>new Date().toISOString()||item.due_at&&item.due_at<=new Date().toISOString()?<Notice text="This form is closed."/>:
      definition.success&&answers.success?<ResponseForm campaign={id} definition={definition.data} initial={answers.data}/>:<Notice text="This form could not be loaded."/>}
  </>;
}
