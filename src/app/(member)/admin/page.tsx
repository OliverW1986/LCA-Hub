import { officer } from "@/server/access";
import { chapterDate } from "@/server/data";
import { Empty,Field,Heading,Notice } from "@/components/ui/controls";
import { createOfficerRole,editMemberProfile,handoff,memberAccess,removeMember,revokeInvite,reviewAccess,saveChapter } from "@/features/access/admin";
import { PhoneField } from "@/components/ui/phone-field";
import { InviteForm } from "./invite-form";

type PendingInvitation = {id:string;email:string;role_id:string;expires_at:string;code:string|null};

export default async function Admin({searchParams}:{searchParams:Promise<{notice?:string}>}){
  const {db,account}=await officer(true);
  const [members,invites,audit,chapter,requests,roles]=await Promise.all([
    db.from("members").select("id,display_name,status,member_roles(role_id),member_contacts(email),member_phones(phone)").order("display_name").limit(200),
    db.rpc("chapter_pending_invitations"),
    db.from("audit_events").select("id,at,action,target_id").order("id",{ascending:false}).limit(50),
    db.from("chapter_settings").select("chapter_name").maybeSingle(),
    db.from("access_requests").select("user_id,email,display_name,requested_at").eq("status","pending").order("requested_at").limit(100),
    db.from("roles").select("id,label").order("label"),
  ]);
  const pendingInvitations=invites.data as PendingInvitation[]|null;
  const roleLabels=new Map(roles.data?.map(({id,label})=>[id,label]));
  return <><Heading title="Administration" description="Manage chapter access and review recent activity."/>
    <div className="stack"><Notice text={(await searchParams).notice}/>
      <div className="columns"><InviteForm roles={roles.data??[]}/><section className="card panel stack"><h2>Pending invitations</h2>
        {invites.error ? <Notice text="Unable to load pending invitations." /> : !pendingInvitations?.length && <Empty>No pending invitations.</Empty>}
        {pendingInvitations?.map((row)=><form className="row" key={row.id} action={revokeInvite}><input type="hidden" name="id" value={row.id}/>
          <div className="flex-1 min-w-0 wrap-anywhere">
            <strong>{row.email}</strong>
            <p className="muted">{roleLabels.get(row.role_id)??row.role_id} · Expires {chapterDate(row.expires_at)}</p>
            {row.code ? <p>Invite code <code>{row.code}</code></p> : <p className="muted">Code unavailable. Generate a new invite for this email to replace it.</p>}
          </div>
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
        {members.error ? <Notice text="Unable to load members." /> : !members.data?.length && <Empty>No members found.</Empty>}
        {members.data?.map((row)=>{
          const contact=row.member_contacts as unknown as {email:string}|null;
          const phone=row.member_phones as unknown as {phone:string}|null;
          return <div key={row.id} className="grid gap-2 border-b border-neutral-200 pb-3 last:border-0 last:pb-0">
            <form className="row" action={memberAccess}>
              <input type="hidden" name="id" value={row.id}/>
              <div className="flex-1 min-w-0 wrap-anywhere">
                <strong>{row.display_name}</strong>
                <p className="muted">{contact?.email??"No email on file"}</p>
              </div>
              <Field label="Status"><select name="status" defaultValue={row.status}><option value="active">Active</option><option value="suspended">Suspended</option></select></Field>
              <Field label="Role"><select name="role" defaultValue={(row.member_roles.find((grant)=>grant.role_id==="admin")?.role_id??row.member_roles.find((grant)=>grant.role_id!=="member")?.role_id??"member")}>{roles.data?.map((role)=><option value={role.id} key={role.id}>{role.label}</option>)}</select></Field>
              <button className="button secondary self-end">Save access</button>
            </form>
            <details className="justify-self-start">
              <summary className="cursor-pointer text-sm font-semibold">Edit profile<span className="sr-only"> for {row.display_name}</span></summary>
              <form className="mt-2 grid gap-2" action={editMemberProfile}>
                <input type="hidden" name="id" value={row.id}/>
                <Field label="Display name"><input name="name" required maxLength={90} defaultValue={row.display_name}/></Field>
                <PhoneField value={phone?.phone}/>
                <p className="muted">Leave the phone number blank to remove it.</p>
                <button className="button secondary">Save member profile</button>
              </form>
            </details>
            {row.id!==account.id&&<details className="justify-self-start">
              <summary className="cursor-pointer text-sm font-semibold text-red-800">Remove member<span className="sr-only"> {row.display_name}</span></summary>
              <form className="mt-2 grid gap-2" action={removeMember}>
                <input type="hidden" name="id" value={row.id}/>
                <p>Permanently remove <strong>{row.display_name}</strong> from the chapter? This revokes access and clears their assignments, registrations, attendance, and volunteer entries.</p>
                <button className="button bg-red-800 text-white">Confirm removal</button>
              </form>
            </details>}
          </div>;
        })}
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
