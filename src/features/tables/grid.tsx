"use client";

import { useMemo,useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { flexRender,getCoreRowModel,getFilteredRowModel,getPaginationRowModel,getSortedRowModel,useReactTable,type ColumnDef,type SortingState } from "@tanstack/react-table";
import { Field,Notice } from "@/components/ui/controls";
import { calculate,type Column,type Row,type Value,type View } from "./model";
import { saveRow,saveView } from "./actions";

function EditRow({row,columns,onSave,onCancel}:{row:Row;columns:Column[];onSave:(row:Row)=>void;onCancel:()=>void}){
  const [base,setBase]=useState(row);
  const [draft,setDraft]=useState<Record<string,Value>>({});
  const [status,setStatus]=useState("");
  const [pending,start]=useTransition();
  const patch=(id:string,value:Value)=>setDraft((old)=>({...old,[id]:value}));
  const stale=base.revision!==row.revision;
  return <form className="card panel stack" onSubmit={(event)=>{
    event.preventDefault();
    if(!Object.keys(draft).length){onCancel();return;}
    start(async()=>{
      const result=await saveRow(base.id,base.revision,draft);
      if(result.error)setStatus(result.error);
      else if(typeof result.revision==="number") onSave({id:base.id,revision:result.revision,values:{...base.values,...draft}});
    });
  }}>
    <h2>Edit row</h2><Notice text={status}/>
    {stale&&<div className="row"><p>A newer revision is available. Your edits are still here.</p><button type="button" className="button secondary" onClick={()=>{setBase(row);setStatus("Review current values before saving.");}}>Use latest revision</button></div>}
    {columns.map((column)=>{
      const value=Object.hasOwn(draft,column.id)?draft[column.id]:base.values[column.id];
      return <Field key={column.id} label={column.label}>
        {column.type==="boolean"||column.type==="choice"
          ? <select value={value===null||value===undefined?"":String(value)} onChange={(event)=>patch(column.id,event.target.value===""?null:column.type==="boolean"?event.target.value==="true":event.target.value)}>
            <option value="">Blank</option>{(column.type==="boolean"?["true","false"]:column.constraints_json.options??[]).map((item)=><option key={item}>{item}</option>)}</select>
          : <input type={column.type==="text"?"text":column.type} maxLength={4000} step={column.type==="number"?"any":undefined} value={String(value??"")}
            onChange={(event)=>patch(column.id,event.target.value===""?null:column.type==="number"?Number(event.target.value):event.target.value)}/>}
      </Field>;
    })}
    <div className="row"><button className="button primary" disabled={pending||stale}>Save row</button><button className="button secondary" type="button" onClick={onCancel}>Cancel</button></div>
  </form>;
}

export function Grid({table,columns,rows,editable,views}:{table:string;columns:Column[];rows:Row[];editable:string[];views:View[]}){
  const router=useRouter();
  const [updates,setUpdates]=useState<Record<string,Row>>({});
  const [sort,setSort]=useState<SortingState>([]);
  const [search,setSearch]=useState("");
  const [edit,setEdit]=useState<string|null>(null);
  const [name,setName]=useState("");
  const [status,setStatus]=useState("");
  const [pending,start]=useTransition();
  const values=useMemo(()=>rows.map((row)=>{
    const local=updates[row.id];
    return local&&local.revision>row.revision?local:row;
  }),[rows,updates]);
  const model=useMemo(()=>values.map((row)=>({...row,values:calculate(columns,row.values)})),[columns,values]);
  const defs=useMemo<ColumnDef<Row>[]>(()=>columns.map((column)=>({
    id:column.id,header:column.label,accessorFn:(row)=>row.values[column.id]??undefined,
    cell:({getValue})=>String(getValue()??""),sortingFn:column.type==="number"||column.type==="formula"?"basic":"alphanumeric",
  })),[columns]);
  // eslint-disable-next-line react-hooks/incompatible-library
  const grid=useReactTable({data:model,columns:defs,state:{sorting:sort,globalFilter:search},onSortingChange:setSort,
    getCoreRowModel:getCoreRowModel(),getSortedRowModel:getSortedRowModel(),getFilteredRowModel:getFilteredRowModel(),
    getPaginationRowModel:getPaginationRowModel(),getRowId:(row)=>row.id});
  const target=values.find(({id})=>id===edit);
  return <div className="stack">
    <section className="card panel stack">
      <div className="row"><Field label="Filter rows"><input value={search} maxLength={140} onChange={(event)=>setSearch(event.target.value)}/></Field>
        {views.length>0&&<Field label="Saved view"><select defaultValue="" onChange={(event)=>{
          const view=views.find(({id})=>id===event.target.value);
          setSearch(view?.config_json.search??"");setSort(view?.config_json.sort??[]);
        }}><option value="">Default</option>{views.map((view)=><option value={view.id} key={view.id}>{view.name}</option>)}</select></Field>}
      </div>
      <div className="table-scroll"><table>
        <thead>{grid.getHeaderGroups().map((group)=><tr key={group.id}>{group.headers.map((header)=><th key={header.id} aria-sort={header.column.getIsSorted()==="asc"?"ascending":header.column.getIsSorted()==="desc"?"descending":"none"}>
          <button onClick={header.column.getToggleSortingHandler()}>{flexRender(header.column.columnDef.header,header.getContext())} {header.column.getIsSorted()&& (header.column.getIsSorted()==="asc"?"↑":"↓")}</button>
        </th>)}{editable.length>0&&<th>Actions</th>}</tr>)}</thead>
        <tbody>{grid.getRowModel().rows.map((row)=><tr key={row.id}>{row.getVisibleCells().map((cell)=><td key={cell.id}>{flexRender(cell.column.columnDef.cell,cell.getContext())}</td>)}
          {editable.length>0&&<td><button className="button secondary" onClick={()=>setEdit(row.id)}>Edit</button></td>}</tr>)}</tbody>
      </table></div>
      {grid.getRowModel().rows.length===0&&<p className="empty">No rows match this view.</p>}
      <div className="row"><button className="button secondary" disabled={!grid.getCanPreviousPage()} onClick={()=>grid.previousPage()}>Previous page</button><button className="button secondary" disabled={!grid.getCanNextPage()} onClick={()=>grid.nextPage()}>Next page</button></div>
      <form className="row" onSubmit={(event)=>{event.preventDefault();start(async()=>{
        const result=await saveView(table,name,{search,sort});
        setStatus(result.error??"View saved."); if(!result.error)router.refresh();
      });}}><Field label="New view name"><input value={name} maxLength={80} required onChange={(event)=>setName(event.target.value)}/></Field><button className="button secondary self-end" disabled={pending}>Save current view</button></form>
      <Notice text={status}/>
    </section>
    {target&&<><button className="button secondary" onClick={()=>router.refresh()}>Reload current values</button>
      <EditRow key={target.id} row={target} columns={columns.filter(({id})=>editable.includes(id))}
        onCancel={()=>setEdit(null)} onSave={(row)=>{setUpdates((old)=>({...old,[row.id]:row}));setEdit(null);router.refresh();}}/></>}
  </div>;
}
