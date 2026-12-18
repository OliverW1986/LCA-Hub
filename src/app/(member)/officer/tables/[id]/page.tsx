import { notFound } from "next/navigation";
import Link from "next/link";
import { officer } from "@/server/access";
import { Field,Heading,Notice } from "@/components/ui/controls";
import { columnAccess,newColumn,newRow } from "@/features/tables/actions";

export default async function ManageTable({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{notice?:string}>}){
  const {db}=await officer();
  const {id}=await params;
  const [table,cols,members,roles]=await Promise.all([
    db.from("data_tables").select("id,name,personal_rows").eq("id",id).maybeSingle(),
    db.from("data_columns").select("id,label,type,data_column_grants(role_id,can_edit)").eq("table_id",id).order("position"),
    db.from("members").select("id,display_name").eq("status","active").order("display_name"),
    db.from("roles").select("id,label").neq("id","admin").order("label"),
  ]);
  if(!table.data)notFound();
  const numeric=cols.data?.filter((column)=>["number","formula"].includes(column.type))??[];
  return <><Heading title={table.data.name} action={<Link className="button secondary" href={`/tables/${id}`}>Open table</Link>}/>
    <div className="stack"><Notice text={(await searchParams).notice}/>
      <form className="card panel stack" action={newColumn}><h2>Add column</h2><input type="hidden" name="table" value={id}/>
        <Field label="Label"><input name="label" required maxLength={100}/></Field>
        <Field label="Type"><select name="type"><option>text</option><option>number</option><option>date</option><option>boolean</option><option>choice</option><option>formula</option></select></Field>
        <Field label="Choice options, one per line"><textarea name="choices"/></Field>
        <fieldset className="columns"><legend>Formula operands (for a formula column)</legend>
          <Field label="Left"><select name="left"><option value="">Select</option>{numeric.map((c)=><option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
          <Field label="Operator"><select name="op">{["+","-","*","/"].map((op)=><option key={op}>{op}</option>)}</select></Field>
          <Field label="Right"><select name="right"><option value="">Select</option>{numeric.map((c)=><option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
        </fieldset>
        <fieldset><legend>Roles that can edit visible rows in this column</legend>{roles.data?.map((role)=><label key={role.id} className="check"><input type="checkbox" name="editors" value={role.id}/>{role.label}</label>)}</fieldset>
        <button className="button primary">Add column</button>
      </form>
      <section className="card panel stack"><h2>Column permissions</h2>
        {cols.data?.filter(({type})=>type!=="formula").map((col)=><form className="row" key={col.id} action={columnAccess}>
          <input type="hidden" name="table" value={id}/><input type="hidden" name="column" value={col.id}/>
          <fieldset><legend>{col.label}</legend>{roles.data?.map((role)=><label className="check" key={role.id}><input type="checkbox" name="editors" value={role.id} defaultChecked={col.data_column_grants.some((grant)=>grant.role_id===role.id&&grant.can_edit)}/>{role.label}</label>)}</fieldset>
          <button className="button secondary">Save access</button>
        </form>)}
      </section>
      <form className="card panel stack" action={newRow}><h2>Add row</h2><input type="hidden" name="table" value={id}/>
        <Field label="Member"><select name="member" required={table.data.personal_rows}><option value="">Unassigned</option>{members.data?.map((row)=><option value={row.id} key={row.id}>{row.display_name}</option>)}</select></Field>
        <button className="button primary">Add row</button>
      </form>
    </div></>;
}
