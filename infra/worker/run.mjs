import pg from "pg";
import webpush from "web-push";

const {CHAPTER_WORKER_URL,VAPID_SUBJECT,VAPID_PUBLIC_KEY,VAPID_PRIVATE_KEY}=process.env;
if(!CHAPTER_WORKER_URL) throw new Error("CHAPTER_WORKER_URL is required");
const database=new pg.Client({connectionString:CHAPTER_WORKER_URL,statement_timeout:25000,connectionTimeoutMillis:5000});
const hasPush=VAPID_SUBJECT&&VAPID_PUBLIC_KEY&&VAPID_PRIVATE_KEY;
if(hasPush) webpush.setVapidDetails(VAPID_SUBJECT,VAPID_PUBLIC_KEY,VAPID_PRIVATE_KEY);

function validEndpoint(value) {
  try {
    const url=new URL(value);
    return url.protocol==="https:"&&!url.port&&!url.username&&!url.password
      && (["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"].includes(url.hostname)
        || url.hostname.endsWith(".notify.windows.com"));
  } catch { return false; }
}

async function deliver(job) {
  if(!job.endpoint)return {error:null,gone:false};
  if(!validEndpoint(job.endpoint))return {error:"Unsupported push endpoint",gone:true};
  try{
    const payload = job.shift_reminder ? JSON.stringify({shiftReminder:true}) : null;
    await webpush.sendNotification({endpoint:job.endpoint,keys:job.keys},payload,{TTL:300,timeout:7000});
    return {error:null,gone:false};
  }catch(error){
    const status=Number(error.statusCode)||0;
    return {error:status?`Push HTTP ${status}`:"Push unavailable",gone:[404,410].includes(status)};
  }
}

await database.connect();
try{
  await database.query("select private.worker_tick()");
  await database.query("select private.worker_shift_tick()");
  if(hasPush){
    const {rows}=await database.query("select * from private.worker_claim(15)");
    for(let offset=0;offset<rows.length;offset+=5){
      await Promise.all(rows.slice(offset,offset+5).map(async(job)=>{
        const result=await deliver(job);
        await database.query("select private.worker_finish($1,$2,$3,$4)",[job.id,job.attempt,result.error,result.gone]);
      }));
    }
  }
}finally{
  await database.end();
}
