import Link from "next/link";
import {officer} from "@/server/access";
import {Empty,Field,Heading,Notice} from "@/components/ui/controls";
import {automation,workspace} from "@/features/workspaces/actions";

const widgets=[
  ["events","Calendar","/calendar"],["tasks","My Tasks","/tasks"],["forms","Forms","/officer/forms"],
  ["volunteer","Volunteer hours","/officer/operations"],["tables","Chapter tables","/officer/tables"],
];

function WorkspaceForm({roles,item}:{roles:{id:string;label:string}[];item?:{id:string;name:string;owner_role_id:string;layout_json:string[]}}){
  return <form className="card panel stack" action={workspace}>
    <h2>{item?"Edit "+item.name:"New workspace"}</h2>
    {item&&<input type="hidden" name="id" value={item.id}/>}
    <Field label="Name"><input name="name" required maxLength={120} defaultValue={item?.name}/></Field>
    <Field label="Owning role"><select name="role" defaultValue={item?.owner_role_id??roles[0]?.id}>{roles.map((role)=><option value={role.id} key={role.id}>{role.label}</option>)}</select></Field>
    <fieldset><legend>Widgets</legend>{widgets.map(([id,label])=><label className="check" key={id}><input type="checkbox" name="widgets" value={id} defaultChecked={item?.layout_json.includes(id)}/>{label}</label>)}</fieldset>
    <button className="button primary">Save workspace</button>
  </form>;
}
function Reminder({item}:{item?:{id:string;label:string;kind:string;lead_minutes:number;enabled:boolean}}){
  return <form className="card panel stack" action={automation}><h2>{item?"Edit "+item.label:"New reminder"}</h2>
    {item&&<input type="hidden" name="id" value={item.id}/>}
    <Field label="Name"><input name="label" required maxLength={120} defaultValue={item?.label}/></Field>
    <Field label="Remind members about"><select name="kind" defaultValue={item?.kind??"task_due"}><option value="task_due">Assigned tasks</option><option value="event_start">Registered events</option><option value="form_due">Assigned forms</option></select></Field>
    <Field label="Minutes before"><input name="lead" type="number" min="5" max="10080" defaultValue={item?.lead_minutes??1440} required/></Field>
    <label className="check"><input name="enabled" type="checkbox" defaultChecked={item?.enabled??true}/> Enabled</label>
    <button className="button primary">Save reminder</button>
  </form>;
}

export default async function Workspaces({searchParams}:{searchParams:Promise<{notice?:string}>}){
  const {db,account}=await officer();
  const [spaces,rules,events,tasks,forms,volunteer,tables,roles,grants]=await Promise.all([
    db.from("workspaces").select("*").order("name"),db.from("automation_rules").select("*").order("label"),
    db.from("events").select("id",{count:"exact",head:true}).gte("starts_at",new Date().toISOString()),
    db.from("task_assignments").select("task_id",{count:"exact",head:true}).eq("member_id",account.id).is("completed_at",null),
    db.from("form_campaigns").select("id",{count:"exact",head:true}),db.from("volunteer_entries").select("id",{count:"exact",head:true}).eq("status","pending"),
    db.from("data_tables").select("id",{count:"exact",head:true}),
    db.from("roles").select("id,label").neq("id","member").order("label"),
    db.from("member_roles").select("role_id").eq("member_id",account.id),
  ]);
  const owned=(roles.data??[]).filter(({id})=>account.admin||grants.data?.some((grant)=>grant.role_id===id));
  const totals=[events.count,tasks.count,forms.count,volunteer.count,tables.count];
  return <><Heading title="Officer workspaces" action={<a className="button secondary" href="/api/reports?volunteer=1">Volunteer report CSV</a>}/>
    <div className="stack"><Notice text={(await searchParams).notice}/>
      {!spaces.data?.length&&<Empty>Create a role-owned workspace to pin chapter reports and tools.</Empty>}
      {spaces.data?.map((item)=><section className="card panel stack" key={item.id}><h2>{item.name}</h2>
        <div className="row">{widgets.map(([id,label,href],i)=>item.layout_json.includes(id)&&<Link className="button secondary" href={href} key={id}>{label} · {totals[i]??0}</Link>)}</div>
        <details><summary>Edit workspace</summary><WorkspaceForm roles={owned} item={item}/></details>
      </section>)}
      <div className="columns"><WorkspaceForm roles={owned}/><Reminder/></div>
      <div className="columns">{rules.data?.map((item)=><Reminder key={item.id} item={item}/>)}</div>
    </div>
  </>;
}
