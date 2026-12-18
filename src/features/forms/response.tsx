"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Upload } from "@/components/ui/upload";
import { Field, Notice } from "@/components/ui/controls";
import { visibleAnswers, type Answers, type Definition } from "./schema";
import { saveAnswer } from "./actions";

export function ResponseForm({campaign,definition,initial}:{campaign:string;definition:Definition;initial:Answers}) {
  const {control,register,setValue,getValues,handleSubmit}=useForm<Answers>({defaultValues:initial});
  const draft=useWatch({control}) as Answers;
  const visible=visibleAnswers(definition,draft);
  const serialized=JSON.stringify(visible.answers);
  const lastSaved=useRef(JSON.stringify(visibleAnswers(definition,initial).answers));
  const queue=useRef<Promise<unknown>>(Promise.resolve());
  const [status,setStatus]=useState("");
  const [submitting,setSubmitting]=useState(false);
  const [done,setDone]=useState(false);
  useEffect(()=>{
    if(done||submitting||lastSaved.current===serialized) return;
    const timer=setTimeout(()=>{
      queue.current=queue.current.catch(()=>{}).then(async()=>{
        const result=await saveAnswer(campaign,JSON.parse(serialized),false);
        if(!result.error) lastSaved.current=serialized;
        setStatus(result.error??"Draft saved.");
      }).catch(()=>setStatus("Draft could not be saved. Check your connection."));
    },800);
    return ()=>clearTimeout(timer);
  },[campaign,serialized,submitting,done]);
  function submit(event:FormEvent<HTMLFormElement>){
    return handleSubmit(async()=>{
      setSubmitting(true);
      try {
        await queue.current;
        const result=await saveAnswer(campaign,visibleAnswers(definition,getValues()).answers,true);
        if(result.error)setStatus(result.error); else setDone(true);
      } catch { setStatus("Your response could not be saved. Check your connection."); }
      finally { setSubmitting(false); }
    })(event);
  }
  return done?<p className="notice" role="status">Your response was submitted.</p>:<form className="card panel stack" onSubmit={(event)=>void submit(event)}>
    {visible.fields.map((field)=>{
      const label=field.label+(field.required?" *":"");
      switch(field.kind){
        case "long": return <Field key={field.id} label={label}><textarea {...register(field.id)} maxLength={8000}/></Field>;
        case "checkbox": return <label className="check" key={field.id}><input type="checkbox" {...register(field.id)}/>{label}</label>;
        case "choice": return <Field key={field.id} label={label}><select {...register(field.id)}><option value="">Select an option</option>{field.options?.map((option)=><option key={option}>{option}</option>)}</select></Field>;
        case "multiple": return <fieldset key={field.id}><legend>{label}</legend>{field.options?.map((option)=><label className="check" key={option}>
          <input type="checkbox" checked={Array.isArray(draft[field.id])&&(draft[field.id] as string[]).includes(option)}
            onChange={(event)=>{
              const old=getValues(field.id);
              const values=Array.isArray(old)?old:[];
              setValue(field.id,event.target.checked?[...values,option]:values.filter((value)=>value!==option));
            }}/>{option}</label>)}</fieldset>;
        case "file": return <fieldset className="stack" key={field.id}><legend>{label}</legend>
          {draft[field.id]&&<a className="button secondary" href={`/api/files/${draft[field.id]}`}>Download current attachment</a>}
          <Upload scope="campaign" id={campaign} onUpload={(id)=>setValue(field.id,id)}/>
        </fieldset>;
        default: return <Field key={field.id} label={label}><input type={field.kind==="short"?"text":field.kind}
          maxLength={field.kind==="short"?300:undefined} step={field.kind==="number"?"any":undefined}
          {...register(field.id,{setValueAs:field.kind==="number"?(value)=>value===""?"":Number(value):(value)=>value})}/></Field>;
      }
    })}
    <Notice text={status}/><button className="button primary" disabled={submitting}>{submitting?"Submitting…":"Submit response"}</button>
  </form>;
}
