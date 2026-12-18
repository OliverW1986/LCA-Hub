import { officer } from "@/server/access";
import { chapterDate } from "@/server/data";
import { Empty,Field,Heading,Notice } from "@/components/ui/controls";
import { createOfficerRole,handoff,memberAccess,revokeInvite,reviewAccess,saveChapter } from "@/features/access/admin";
import { InviteForm } from "./invite-form";

export default async function Admin({searchParams}:{searchParams:Promise<{notice?:string}>}){
  const {db}=await officer(true);
  const [members,invites,audit,chapter,requests,roles]=await Promise.all([
    db.from("members").select("id,display_name,status,member_roles(role_id)").order("display_name").limit(200),
    db.from("invitations").select("id,email,role_id,expires_at").is("redeemed_at",null).is("revoked_at",null).gte("expires_at",new Date().toISOString()).order("expires_at").limit(100),
    db.from("audit_events").select("id,at,action,target_id").order("id",{ascending:false}).limit(50),
    db.from("chapter_settings").select("chapter_name").maybeSingle(),
    db.from("access_requests").select("user_id,email,display_name,requested_at").eq("status","pending").order("requested_at").limit(100),
    db.from("roles").select("id,label").order("label"),
  ]);
  return <><Heading title="Administration" description="Manage chapter access and review recent activity."/>
    <div className="stack"><Notice text={(await searchParams).notice}/>
      <div className="columns"><InviteForm roles={roles.data??[]}/><section className="card panel stack"><h2>Pending invitations</h2>
        {!invites.data?.length&&<Empty>No pending invitations.</Empty>}
        {invites.data?.map((row)=><form className="row" key={row.id} action={revokeInvite}><input type="hidden" name="id" value={row.id}/>
          <div className="flex-1"><strong>{row.email}</strong><p className="muted">{row.role_id} · Expires {chapterDate(row.expires_at)}</p></div>
          <button className="button secondary">Revoke</button></form>)}
      </section></div>
      <section className="card panel stack"><h2>Access requests</h2>
        {requests.error ? <Notice text="Unable to load access requests." /> : !requests.data?.length && <Empty>No pending requests.</Empty>}
        {requests.data?.map((row)=><form className="row" action={reviewAccess} key={row.user_id}>
          <input type="hidden" name="id" value={row.user_id} />
          <div className="flex-1"><strong>{row.display_name}</strong><p className="muted">{row.email} · {chapterDate(row.requested_at)}</p></div>
          <button className="button primary" name="decision" value="approve">Approve as member</button>
          <button className="button secondary" name="decision" value="deny">Deny</button>
        </form>)}
      </section>
      <section className="card panel stack"><h2>Member access</h2>
        {members.data?.map((row)=><form className="row" key={row.id} action={memberAccess}>
          <input type="hidden" name="id" value={row.id}/><strong className="flex-1">{row.display_name}</strong>
          <Field label="Status"><select name="status" defaultValue={row.status}><option value="active">Active</option><option value="suspended">Suspended</option></select></Field>
          <Field label="Role"><select name="role" defaultValue={(row.member_roles.find((grant)=>grant.role_id==="admin")?.role_id??row.member_roles.find((grant)=>grant.role_id!=="member")?.role_id??"member")}>{roles.data?.map((role)=><option value={role.id} key={role.id}>{role.label}</option>)}</select></Field>
          <button className="button secondary self-end">Save access</button>
        </form>)}
      </section>
      <div className="columns">
        <form className="card panel stack" action={handoff}><h2>Transfer an officer role</h2>
          <Field label="Outgoing member"><select name="from" required><option value="">Select member</option>
            {members.data?.filter((row)=>row.status==="active"&&row.member_roles.some((grant)=>grant.role_id!=="member")).map((row)=><option key={row.id} value={row.id}>{row.display_name}</option>)}</select></Field>
          <Field label="Incoming member"><select name="to" required><option value="">Select member</option>
            {members.data?.filter((row)=>row.status==="active").map((row)=><option key={row.id} value={row.id}>{row.display_name}</option>)}</select></Field>
          <Field label="Role"><select name="role">{roles.data?.filter(({id})=>id!=="member").map((role)=><option value={role.id} key={role.id}>{role.label}</option>)}</select></Field>
          <button className="button primary">Transfer role</button>
        </form>
        <form className="card panel stack" action={saveChapter}><h2>Chapter settings</h2>
          <Field label="Chapter name"><input name="name" required maxLength={120} defaultValue={chapter.data?.chapter_name}/></Field>
          <button className="button primary">Save settings</button>
        </form>
      </div>
      <form className="card panel stack" action={createOfficerRole}><h2>New officer role</h2>
        <Field label="Role name"><input name="label" required maxLength={70}/></Field>
        <button className="button primary">Create officer role</button>
      </form>
      <section className="card panel stack"><h2>Recent audit activity</h2>
        {!audit.data?.length&&<Empty>No audit entries.</Empty>}
        {audit.data?.map((entry)=><div className="row" key={entry.id}><time className="muted">{chapterDate(entry.at)}</time><code>{entry.action}</code></div>)}
      </section>
    </div>
  </>;
}
