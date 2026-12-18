import { member } from "@/server/access";

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  const {db}=await member();
  const {id}=await params;
  const {data}=await db.from("files").select("bucket,object_key,filename,mime_type").eq("id",id).maybeSingle();
  if (!data) return new Response("Attachment not found.",{status:404});
  const download=await db.storage.from(data.bucket).download(data.object_key).asStream();
  if (download.error) return new Response("Attachment not found.",{status:404});
  const inline=new URL(request.url).searchParams.get("inline")==="1"&&data.mime_type.startsWith("image/");
  const filename=encodeURIComponent(data.filename.replace(/[\r\n]/g,"")).replace(/['()*]/g,(char)=>`%${char.charCodeAt(0).toString(16)}`);
  return new Response(download.data,{headers:{
    "Cache-Control":"private, no-store","Content-Type":data.mime_type,"X-Content-Type-Options":"nosniff",
    "Content-Disposition":`${inline?"inline":"attachment"}; filename*=UTF-8''${filename}`,
  }});
}
