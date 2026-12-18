import Link from "next/link";
import { member } from "@/server/access";
import { Empty,Heading } from "@/components/ui/controls";
export default async function Tables(){
  const {db}=await member();
  const {data}=await db.from("data_tables").select("id,name").order("name").limit(100);
  return <><Heading title="Chapter tables"/><div className="stack">{!data?.length&&<Empty>No tables are available.</Empty>}
    {data?.map((table)=><Link className="card panel" href={`/tables/${table.id}`} key={table.id}>{table.name}</Link>)}</div></>;
}
