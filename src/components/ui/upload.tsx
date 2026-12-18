"use client";

import { useState } from "react";
import { Field, Notice } from "./controls";

export function Upload({ scope, id, onUpload }: { scope: "announcement"|"campaign"; id: string; onUpload?: (id:string)=>void }) {
  const [status,setStatus] = useState("");
  const [file,setFile] = useState<File>();
  const [pending,setPending] = useState(false);
  async function upload() {
    if (!file) return;
    setPending(true);
    try {
      const body=new FormData();
      body.set("file",file); body.set(scope,id);
      const response=await fetch("/api/files",{ method:"POST",body });
      const result=await response.json();
      if (!response.ok) { setStatus(result.error || "Upload failed."); return; }
      setStatus(`Uploaded ${file.name}`);
      onUpload?.(result.id);
    } catch { setStatus("Upload failed."); }
    finally { setPending(false); }
  }
  return <div className="stack">
    <Field label="Attachment (JPEG, PNG, WebP, or PDF)"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event)=>setFile(event.target.files?.[0])}/></Field>
    <button type="button" className="button secondary" disabled={pending||!file} onClick={upload}>{pending?"Uploading…":"Upload attachment"}</button>
    <Notice text={status}/>
  </div>;
}
