import {createCipheriv,createDecipheriv,createHash,randomBytes} from "node:crypto";
import {cookies} from "next/headers";
import {definitionSchema,type Answers,type Definition,type FormField} from "@/features/forms/schema";

export const GOOGLE_COOKIE="chapter-google";
export const GOOGLE_STATE="chapter-google-state";
const googleBase="https://sheets.googleapis.com";
const scopes=[
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/forms.body.readonly",
  "https://www.googleapis.com/auth/forms.responses.readonly",
];

export function googleConfigured(){
  return Boolean(process.env.GOOGLE_TRANSFER_CLIENT_ID&&process.env.GOOGLE_TRANSFER_CLIENT_SECRET&&
    process.env.GOOGLE_TRANSFER_COOKIE_KEY&&Buffer.from(process.env.GOOGLE_TRANSFER_COOKIE_KEY,"base64url").length===32);
}
export function cookieOptions(maxAge:number){
  return {httpOnly:true,sameSite:"lax" as const,secure:process.env.APP_ORIGIN?.startsWith("https:"),path:"/",maxAge};
}
function key(){
  const value=Buffer.from(process.env.GOOGLE_TRANSFER_COOKIE_KEY??"","base64url");
  if(value.length!==32)throw new Error("Google integration is not configured.");
  return value;
}
export function seal(data:Record<string,unknown>){
  const iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key(),iv);
  const bytes=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString("base64url");
}
export function open<T>(value:string|undefined):T|null{
  if(!value)return null;
  try{
    const bytes=Buffer.from(value,"base64url");
    const cipher=createDecipheriv("aes-256-gcm",key(),bytes.subarray(0,12));
    cipher.setAuthTag(bytes.subarray(12,28));
    return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString()) as T;
  }catch{return null;}
}
export async function googleToken(member:string){
  const session=open<{member:string;expires:number;access:string}>((await cookies()).get(GOOGLE_COOKIE)?.value);
  return session&&session.member===member&&session.expires>Date.now()?session.access:null;
}
export function startConsent(member:string){
  const verifier=randomBytes(32).toString("base64url");
  const state=randomBytes(24).toString("base64url");
  const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search=new URLSearchParams({
    client_id:process.env.GOOGLE_TRANSFER_CLIENT_ID!,redirect_uri:new URL("/api/google/callback",process.env.APP_ORIGIN).href,
    response_type:"code",scope:scopes.join(" "),state,code_challenge:createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method:"S256",access_type:"online",prompt:"consent",
  }).toString();
  return {url,stateCookie:seal({state,verifier,member,expires:Date.now()+600000})};
}
export async function exchangeConsent(code:string,verifier:string){
  const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({
    code,code_verifier:verifier,client_id:process.env.GOOGLE_TRANSFER_CLIENT_ID!,client_secret:process.env.GOOGLE_TRANSFER_CLIENT_SECRET!,
    redirect_uri:new URL("/api/google/callback",process.env.APP_ORIGIN).href,grant_type:"authorization_code",
  }),signal:AbortSignal.timeout(15000),cache:"no-store"});
  if(!response.ok)throw new Error("Google consent could not be completed.");
  const data=await response.json() as {access_token?:string;expires_in:number};
  if(!data.access_token)throw new Error("Google consent did not return an access token.");
  return {access:data.access_token,expires:Date.now()+Math.min(data.expires_in,3600)*1000-30000};
}
export async function googleApi<T>(access:string,path:string,body?:unknown,method="POST"):Promise<T>{
  const response=await fetch(path.startsWith("/v1/forms")?"https://forms.googleapis.com"+path:googleBase+path,{
    method:body===undefined?"GET":method,headers:{Authorization:`Bearer ${access}`,...(body===undefined?{}:{"Content-Type":"application/json"})},
    body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",signal:AbortSignal.timeout(20000),
  });
  if(!response.ok)throw new Error(`Google returned HTTP ${response.status}. Check consent, file access, and API configuration.`);
  return (response.status===204?{}:await response.json()) as T;
}
export function sourceId(value:string){
  const match=value.trim().match(/(?:^|\/d\/)([\w-]{10,150})(?=\/|\?|#|$)/);
  if(!match)throw new Error("Use a Google file ID or an editor link.");
  return match[1];
}
export async function sheetPreview(access:string,id:string,tab:string){
  const range=`'${tab.replaceAll("'","''")}'!A1:AO501`;
  const data=await googleApi<{values?:unknown[][]}>(access,`/v4/spreadsheets/${id}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`);
  const [header,...rows]=data.values??[];
  if(!header||!header.length||header.length>40||rows.some((row)=>row.length>header.length))throw new Error("The first row must name up to 40 columns and cover every populated column.");
  if(rows.length>=500)throw new Error("The tab is too large for one preview. Split it into tabs with fewer than 500 data rows.");
  return {headers:header.map(String),rows:rows.filter((row)=>row.some((cell)=>String(cell??"").trim())).map((row)=>row.map((cell)=>String(cell??"").slice(0,4000)))};
}

type GoogleQuestion={
  questionId:string;required?:boolean;textQuestion?:{paragraph?:boolean};
  choiceQuestion?:{type:string;options:{value?:string;isOther?:boolean;goToSectionId?:string;goToAction?:string}[]};
  dateQuestion?:{includeTime?:boolean;includeYear?:boolean};
};
type GoogleForm={info:{title:string};items?:{title?:string;questionItem?:{question:GoogleQuestion};pageBreakItem?:unknown}[]};
type GoogleResponse={responseId:string;lastSubmittedTime?:string;answers?:Record<string,{textAnswers?:{answers:{value:string}[]}}>};

function stableFieldId(formId:string,questionId:string){
  const hash=createHash("sha256").update(formId+":"+questionId).digest("hex");
  return `${hash.slice(0,8)}-${hash.slice(8,12)}-4${hash.slice(13,16)}-8${hash.slice(17,20)}-${hash.slice(20,32)}`;
}
export async function formPreview(access:string,id:string){
  const raw=await googleApi<GoogleForm>(access,`/v1/forms/${id}`);
  const unsupported:string[]=[];
  const mapping=new Map<string,FormField>();
  for(const item of raw.items??[]){
    const question=item.questionItem?.question;
    const title=item.title??"Untitled Google item";
    if(!question||mapping.size>=60){unsupported.push(title);continue;}
    const field:FormField={id:stableFieldId(id,question.questionId),label:title.slice(0,140),kind:"short",required:!!question.required};
    if(question.textQuestion)field.kind=question.textQuestion.paragraph?"long":"short";
    else if(question.dateQuestion?.includeYear&&!question.dateQuestion.includeTime)field.kind="date";
    else if(question.choiceQuestion&&["RADIO","DROP_DOWN","CHECKBOX"].includes(question.choiceQuestion.type)
      && question.choiceQuestion.options.every((option)=>option.value&&!option.isOther&&!option.goToAction&&!option.goToSectionId)){
      field.kind=question.choiceQuestion.type==="CHECKBOX"?"multiple":"choice";
      field.options=question.choiceQuestion.options.map((option)=>option.value!);
    }else{unsupported.push(title);continue;}
    mapping.set(question.questionId,field);
  }
  const definition=definitionSchema.safeParse({version:1,fields:[...mapping.values()]});
  if(!definition.success)throw new Error("The form has no compatible definition or exceeds the supported field limits.");
  const responses:{id:string;answers:Answers;submittedAt:string|null}[]=[];
  let page="";
  do{
    const result:{responses?:GoogleResponse[];nextPageToken?:string}=await googleApi(access,`/v1/forms/${id}/responses?pageSize=200${page?"&pageToken="+encodeURIComponent(page):""}`);
    for(const item of result.responses??[]){
      const answers:Answers={};
      for(const [questionId,response] of Object.entries(item.answers??{})){
        const field=mapping.get(questionId);
        const values=response.textAnswers?.answers.map(({value})=>value);
        if(field&&values?.length)answers[field.id]=field.kind==="multiple"?values:values[0];
      }
      responses.push({id:item.responseId,answers,submittedAt:item.lastSubmittedTime??null});
    }
    page=result.nextPageToken??"";
    if(responses.length>1000)throw new Error("This form has more than 1,000 responses. Export responses from its linked Sheet and import in batches.");
  }while(page);
  return {title:raw.info.title,definition:definition.data,unsupported,responses};
}
export function googleQuestions(definition:Definition){
  const optionsSkipped=definition.fields.filter((field)=>field.when||field.kind==="file"||field.kind==="number").map(({label})=>label);
  const requests=definition.fields.filter((field)=>field.kind!=="file").map((field,index)=>{
    const question={required:field.required,...(field.kind==="date"?{dateQuestion:{includeYear:true}}:
      field.kind==="checkbox"||field.kind==="multiple"||field.kind==="choice"?{choiceQuestion:{
        type:field.kind==="choice"?"RADIO":"CHECKBOX",
        options:(field.kind==="checkbox"?["Yes"]:field.options??[]).map((value)=>({value})),
      }}:{textQuestion:{paragraph:field.kind==="long"}})};
    return {createItem:{item:{title:field.label,questionItem:{question}},location:{index}}};
  });
  return {requests,optionsSkipped};
}
