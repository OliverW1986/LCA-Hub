import { member } from "@/server/access";
import { mimeOf } from "@/server/file-types";

const LIMIT=10*1024*1024;

export async function POST(request: Request) {
  const length=Number(request.headers.get("content-length"));
  if (request.headers.get("origin")!==process.env.APP_ORIGIN) return Response.json({error:"Invalid origin."},{status:403});
  if (!length||length>LIMIT+8192) return Response.json({error:"Maximum attachment size is 10 MiB."},{status:413});
  const { db }=await member();
  const body=await request.formData().catch(()=>null);
  const file=body?.get("file");
  if (!(file instanceof File)||file.size<1||file.size>LIMIT) return Response.json({error:"Choose a supported attachment under 10 MiB."},{status:400});
  const bytes=new Uint8Array(await file.arrayBuffer());
  const mime=mimeOf(bytes);
  if (!mime||mime!==file.type) return Response.json({error:"The file type does not match its contents."},{status:400});
  const { data,error }=await db.rpc("chapter_reserve_file",{
    p_name:file.name,p_mime:mime,p_size:file.size,p_announcement:body?.get("announcement")||null,p_campaign:body?.get("campaign")||null,
  });
  if (error||!data) return Response.json({error:error?.code==="P0001"?error.message:"Attachment is unavailable."},{status:403});
  const uploaded=await db.storage.from("chapter-private").upload(data.key,bytes,{contentType:mime,upsert:false});
  if (uploaded.error) return Response.json({error:"Storage could not accept the attachment."},{status:502});
  const finished=await db.rpc("chapter_finish_file",{p_file:data.id});
  if (finished.error) return Response.json({error:"Storage could not confirm the attachment."},{status:502});
  return Response.json({id:data.id},{status:201});
}
