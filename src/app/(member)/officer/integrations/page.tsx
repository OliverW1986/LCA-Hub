import Link from "next/link";
import {officer} from "@/server/access";
import {Field,Heading,Notice} from "@/components/ui/controls";
import {commitGoogle,disconnectGoogle,exportGoogle,previewGoogle} from "@/features/integrations/actions";
import {SourcePicker} from "@/features/integrations/source-picker";
import {googleConfigured,googleToken} from "@/features/integrations/google";

export default async function GoogleIntegration({searchParams}:{searchParams:Promise<{run?:string;notice?:string}>}){
  const {db,account}=await officer();
  const {run,notice}=await searchParams;
  const [token,tables,forms,transfers]=await Promise.all([
    googleConfigured()?googleToken(account.id):null,db.from("data_tables").select("id,name").order("name"),
    db.from("form_campaigns").select("id,title").order("title"),
    db.from("transfer_runs").select("id,kind,status,source_id,payload,result").order("created_at",{ascending:false}).limit(20),
  ]);
  const selected=transfers.data?.find(({id})=>id===run);
  const payload=selected?.payload;
  const result=selected?.result;
  return <><Heading title="Google Workspace" description="Preview an import or export chapter data."/>
    <div className="stack"><Notice text={notice}/>
      {!googleConfigured()&&<Notice text="A custodian must configure Google Workspace credentials before connecting."/>}
      {googleConfigured()&&!token&&<Link className="button primary" href="/api/google/start" prefetch={false}>Connect Google</Link>}
      {token&&<>
        <form action={disconnectGoogle}><button className="button secondary">Disconnect Google</button></form>
        <div className="columns">
          <form className="card panel stack" action={previewGoogle}><h2>Preview an import</h2>
            <SourcePicker enabled={Boolean(process.env.GOOGLE_PICKER_API_KEY&&process.env.GOOGLE_PICKER_APP_ID)}/>
            <p className="muted">Sheets require app-level access to the selected file. Use a tab with column headers and a stable unique record ID.</p>
            <button className="button primary">Load preview</button>
          </form>
          <form className="card panel stack" action={exportGoogle}><h2>Export chapter data</h2>
            <Field label="Report"><select name="source"><option value="volunteer">Volunteer hours</option>
              {tables.data?.map((table)=><option key={table.id} value={`table:${table.id}`}>Table · {table.name}</option>)}
              {forms.data?.map((form)=><option key={form.id} value={`form:${form.id}`}>Form · {form.title}</option>)}
            </select></Field>
            <Field label="Destination"><select name="format"><option value="sheet">Google Sheet</option><option value="form">Draft Google Form with separate response Sheet</option></select></Field>
            <Field label="Destination title"><input name="title" maxLength={100} required/></Field>
            <label className="check"><input name="confirm" type="checkbox"/> Accept simplified rules and number fields, and omission of file fields when a Google Form is created</label>
            <button className="button primary">Export</button>
          </form>
        </div>
      </>}
      {selected?.status==="staged"&&(selected.kind==="sheet_import"||selected.kind==="form_import")&&<form className="card panel stack" action={commitGoogle}>
        <h2>Review import</h2><input type="hidden" name="id" value={selected.id}/>
        <Field label="Name in chapter portal"><input name="name" defaultValue={payload.title??"Imported Sheet"} required maxLength={120}/></Field>
        {selected.kind==="sheet_import"&&<>
          <p>{payload.rows?.length??0} rows to check for import.</p>
          <Field label="Column containing the stable record ID"><select name="key" required>{payload.headers?.map((header:string,index:number)=><option key={index} value={index}>{header||`Column ${index+1}`}</option>)}</select></Field>
          <div className="table-scroll"><table><thead><tr>{payload.headers?.map((header:string,i:number)=><th key={i}>{header}</th>)}</tr></thead>
            <tbody>{payload.rows?.slice(0,5).map((row:string[],i:number)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>
        </>}
        {selected.kind==="form_import"&&<>
          <p>{payload.definition?.fields?.length??0} compatible fields and {payload.responses?.length??0} historical responses.</p>
          {(payload.unsupported?.length??0)>0&&<Notice text={`Skipped fields or sections: ${payload.unsupported.join(", ")}`}/>}
        </>}
        <button className="button primary">Confirm import</button>
      </form>}
      {selected&&result&&<section className="card panel stack"><h2>Transfer result</h2>
        {result.error&&<Notice text={result.error}/>}
        {typeof result.added==="number"&&<p>{result.added} imported · {result.duplicates} already present</p>}
        {result.table&&<Link className="button secondary" href={`/tables/${result.table}`}>Open imported table</Link>}
        {result.version&&<a className="button secondary" href={`/api/reports?version=${result.version}`}>Download historical responses</a>}
        {result.formId&&<a className="button secondary" href={`https://docs.google.com/forms/d/${encodeURIComponent(result.formId)}/edit`}>Open Google Form</a>}
        {result.sheetId&&<a className="button secondary" href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(result.sheetId)}/edit`}>Open Google Sheet</a>}
        {result.mapping?.length>0&&<p>Fields with a simplified mapping or omission: {result.mapping.join(", ")}</p>}
      </section>}
      <section className="card panel stack"><h2>Recent transfers</h2>{transfers.data?.map((row)=><Link key={row.id} href={`?run=${row.id}`}>{row.kind.replaceAll("_"," ")} · {row.status}</Link>)}</section>
    </div>
  </>;
}
