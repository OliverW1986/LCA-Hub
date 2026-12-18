import { notFound } from "next/navigation";
import { Heading } from "@/components/ui/controls";
import { loadTable } from "@/features/tables/load";
import { Grid } from "@/features/tables/grid";
export default async function Table({params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  const {table,...grid}=await loadTable(id);
  if(!table)notFound();
  return <><Heading title={table.name} action={<a className="button secondary" href={`/api/reports?table=${id}`}>Download CSV</a>}/><Grid table={id} {...grid}/></>;
}
