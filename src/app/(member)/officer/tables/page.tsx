import Link from "next/link";
import { officer } from "@/server/access";
import { Empty,Field,Heading,Notice } from "@/components/ui/controls";
import { newTable } from "@/features/tables/actions";
export default async function ManageTables({searchParams}:{searchParams:Promise<{notice?:string}>}){
  const {db}=await officer();
  const [tables,audiences]=await Promise.all([db.from("data_tables").select("id,name").order("name"),db.from("audiences").select("id,name").order("name")]);
  return <><Heading title="Configurable tables"/><div className="stack"><Notice text={(await searchParams).notice}/>
    <section className="card panel stack"><h2>Existing tables</h2>{!tables.data?.length&&<Empty>No tables yet.</Empty>}
      {tables.data?.map((table)=><Link key={table.id} href={`/officer/tables/${table.id}`}>{table.name}</Link>)}</section>
    <form className="card panel stack" action={newTable}><h2>New table</h2>
      <Field label="Name"><input name="name" required maxLength={120}/></Field>
      <Field label="Audience"><select name="audience" required>{audiences.data?.map((row)=><option value={row.id} key={row.id}>{row.name}</option>)}</select></Field>
      <label className="check"><input type="checkbox" name="personal"/> Members see only rows assigned to them</label>
      <button className="button primary">Create table</button>
    </form></div></>;
}
