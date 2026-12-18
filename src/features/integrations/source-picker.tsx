"use client";

import {useState,useTransition} from "react";
import {Field,Notice} from "@/components/ui/controls";

type PickerResponse={action:string;docs?:{id:string}[]};
type PickerBuilder={
  setOAuthToken(value:string):PickerBuilder;
  setDeveloperKey(value:string):PickerBuilder;
  setAppId(value:string):PickerBuilder;
  setOrigin(value:string):PickerBuilder;
  setSelectableMimeTypes(value:string):PickerBuilder;
  addView(view:unknown):PickerBuilder;
  setCallback(handler:(data:PickerResponse)=>void):PickerBuilder;
  build():{setVisible(visible:boolean):void};
};
type GoogleWindow=Window&{
  gapi?:{load(name:string,options:{callback:()=>void;onerror:()=>void;timeout:number;ontimeout:()=>void}):void};
  google?:{picker:{
    Action:{PICKED:string};ViewId:{SPREADSHEETS:string};DocsViewMode:{LIST:string};
    DocsView:new(id:string)=>{setMode(mode:string):unknown};PickerBuilder:new()=>PickerBuilder;
  }};
};

async function loadPicker(){
  const browser=window as GoogleWindow;
  if(!browser.gapi) await new Promise<void>((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="https://apis.google.com/js/api.js";script.async=true;
    script.onload=()=>resolve();script.onerror=()=>reject(new Error("Google Picker did not load."));
    document.head.append(script);
  });
  await new Promise<void>((resolve,reject)=>{
    const fail=()=>reject(new Error("Google Picker did not load."));
    if(!browser.gapi){fail();return;}
    browser.gapi.load("picker",{callback:resolve,onerror:fail,timeout:10000,ontimeout:fail});
  });
  if(!browser.google?.picker)throw new Error("Google Picker did not load.");
  return browser.google.picker;
}

export function SourcePicker({enabled}:{enabled:boolean}){
  const [source,setSource]=useState("");
  const [kind,setKind]=useState("sheet");
  const [status,setStatus]=useState("");
  const [pending,start]=useTransition();
  function pick(){
    start(async()=>{
      setStatus("");
      try{
        const response=await fetch("/api/google/picker",{method:"POST"});
        if(!response.ok)throw new Error("Reconnect Google to choose a Sheet.");
        const {access,apiKey,appId}=await response.json() as {access:string;apiKey:string;appId:string};
        const picker=await loadPicker();
        const view=new picker.DocsView(picker.ViewId.SPREADSHEETS);
        view.setMode(picker.DocsViewMode.LIST);
        new picker.PickerBuilder().setOAuthToken(access).setDeveloperKey(apiKey).setAppId(appId)
          .setOrigin(window.location.origin).addView(view).setSelectableMimeTypes("application/vnd.google-apps.spreadsheet")
          .setCallback((data)=>{if(data.action===picker.Action.PICKED&&data.docs?.[0]?.id)setSource(data.docs[0].id);}).build().setVisible(true);
      }catch(error){setStatus(error instanceof Error?error.message:"Google Picker could not open.");}
    });
  }
  return <>
    <Field label="Source type"><select name="kind" value={kind} onChange={(event)=>{setKind(event.target.value);setSource("");}}><option value="sheet">Google Sheet</option><option value="form">Google Form and responses</option></select></Field>
    <Field label="Google file editor URL or ID"><input name="source" required maxLength={350} value={source} onChange={(event)=>setSource(event.target.value)}/></Field>
    {kind==="sheet"&&<><Field label="Sheet tab name"><input name="tab" placeholder="Sheet1" maxLength={100}/></Field>
      {enabled&&<button className="button secondary" type="button" disabled={pending} onClick={pick}>Choose from Google Drive</button>}</>}
    <Notice text={status}/>
  </>;
}
