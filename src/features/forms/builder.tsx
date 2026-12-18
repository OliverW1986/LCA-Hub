"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { definitionSchema, kinds, kindLabels, type Definition, type FormField } from "./schema";
import { Field, Notice } from "@/components/ui/controls";

export function Builder({initial,templates}:{initial?:Definition;templates:{id:string;title:string;definition:Definition}[]}) {
  const [fields,setFields]=useState<FormField[]>(initial?.fields??[]);
  const [preview,setPreview]=useState(false);
  const [tried,setTried]=useState(false);
  const definition={version:1 as const,fields};
  const parsed=definitionSchema.safeParse(definition);
  function change(id:string,patch:Partial<FormField>) { setFields((old)=>old.map((item)=>item.id===id?{...item,...patch}:item)); }
  function move(index:number,by:number) {
    setFields((old)=>{
      const items=[...old];
      [items[index],items[index+by]]=[items[index+by],items[index]];
      return items;
    });
  }
  return <div className="stack">
    <input type="hidden" name="definition" value={JSON.stringify(definition)}/>
    <div className="row">
      <button className="button secondary" type="button" disabled={fields.length>=60}
        onClick={()=>setFields((old)=>[...old,{id:crypto.randomUUID(),label:"",kind:"short",required:false}])}><Plus size={17}/> Add field</button>
      <button className="button secondary" type="button" onClick={()=>{setPreview(!preview);setTried(true);}}>{preview?"Edit fields":"Preview fields"}</button>
      {templates.length>0&&<Field label="Load a template"><select value="" onChange={(event)=>{
        const template=templates.find(({id})=>id===event.target.value);
        if(template&&(!fields.length||window.confirm("Replace the current fields with this template?"))) setFields(template.definition.fields);
      }}><option value="">Select a template</option>{templates.map(({id,title})=><option key={id} value={id}>{title}</option>)}</select></Field>}
    </div>
    {tried&&!parsed.success&&<Notice text={parsed.error.issues[0].message}/>}
    {fields.map((field,index)=>{
      const previous=fields.slice(0,index).filter(({kind})=>kind!=="multiple"&&kind!=="file");
      const source=previous.find(({id})=>id===field.when?.fieldId);
      if(preview) return <div className="card panel stack" key={field.id}><strong>{field.label||"Untitled field"}</strong><p className="muted">{kindLabels[field.kind]}{field.required?" · Required":""}{source?` · Shown when ${source.label} equals ${field.when?.equals}`:""}</p>{field.options?.join(", ")}</div>;
      return <fieldset className="stack" key={field.id}>
        <legend>Field {index+1}</legend>
        <Field label="Field label"><input value={field.label} required maxLength={140} onChange={(event)=>change(field.id,{label:event.target.value})}/></Field>
        <Field label="Field type"><select value={field.kind} onChange={(event)=>change(field.id,{kind:event.target.value as FormField["kind"],options:undefined})}>
          {kinds.map((kind)=><option key={kind} value={kind}>{kindLabels[kind]}</option>)}</select></Field>
        {["choice","multiple"].includes(field.kind)&&<Field label="Choices, one per line"><textarea value={(field.options??[]).join("\n")} onChange={(event)=>change(field.id,{options:event.target.value.split("\n")})}/></Field>}
        <label className="check"><input type="checkbox" checked={field.required} onChange={(event)=>change(field.id,{required:event.target.checked})}/> Required</label>
        {previous.length>0&&<Field label="Show when earlier field equals"><select value={field.when?.fieldId??""} onChange={(event)=>{
          const source=previous.find(({id})=>id===event.target.value);
          change(field.id,{when:source?{fieldId:source.id,equals:source.kind==="checkbox"?true:source.kind==="number"?0:source.options?.[0]??""}:undefined});
        }}><option value="">Always shown</option>{previous.map(({id,label})=><option value={id} key={id}>{label||"Untitled field"}</option>)}</select></Field>}
        {source&&field.when&&<Field label="Matching value">
          {source.kind==="checkbox"||source.kind==="choice"
            ? <select value={String(field.when.equals)} onChange={(event)=>change(field.id,{when:{fieldId:source.id,equals:source.kind==="checkbox"?event.target.value==="true":event.target.value}})}>
              {(source.kind==="checkbox"?["true","false"]:source.options??[]).map((value)=><option key={value}>{value}</option>)}</select>
            : <input type={source.kind==="number"?"number":source.kind==="date"?"date":"text"} value={String(field.when.equals)} onChange={(event)=>change(field.id,{when:{fieldId:source.id,equals:source.kind==="number"?Number(event.target.value):event.target.value}})}/>}
        </Field>}
        <div className="row">
          <button className="button secondary" aria-label="Move field up" type="button" disabled={index===0} onClick={()=>move(index,-1)}><ChevronUp size={17}/></button>
          <button className="button secondary" aria-label="Move field down" type="button" disabled={index===fields.length-1} onClick={()=>move(index,1)}><ChevronDown size={17}/></button>
          <button className="button secondary" aria-label="Remove field" type="button" onClick={()=>setFields((old)=>old.filter(({id})=>id!==field.id).map((item)=>item.when?.fieldId===field.id?{...item,when:undefined}:item))}><Trash2 size={17}/></button>
        </div>
      </fieldset>;
    })}
  </div>;
}
