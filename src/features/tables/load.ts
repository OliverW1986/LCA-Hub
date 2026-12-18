import { member } from "@/server/access";
import { readPages } from "@/server/pagination";
import type { Column,Row,View } from "./model";

export async function loadTable(id:string){
  const {db}=await member();
  const [table,cols,rows,allowed,views]=await Promise.all([
    db.from("data_tables").select("id,name,personal_rows").eq("id",id).maybeSingle(),
    db.from("data_columns").select("id,label,type,position,constraints_json,formula_json").eq("table_id",id).order("position"),
    readPages((first,last)=>db.from("data_rows").select("id,revision,data_cells(column_id,value_json)")
      .eq("table_id",id).order("created_at").order("id").range(first,last)),
    db.rpc("chapter_editable_columns",{p_table:id}),
    db.from("data_views").select("id,name,config_json").eq("table_id",id).order("name"),
  ]);
  if([table,cols,allowed,views].some((result)=>result.error))throw new Error("Table could not be loaded");
  return {table:table.data,columns:(cols.data??[]) as Column[],rows:rows.map((row)=>({
    id:row.id,revision:row.revision,values:Object.fromEntries(row.data_cells.map((cell)=>[cell.column_id,cell.value_json])),
  })) as Row[],editable:(allowed.data??[]) as string[],views:(views.data??[]) as View[]};
}
