"use client";

import { useActionState } from "react";
import { invite } from "@/features/access/admin";
import { Button } from "@/components/ui/button";
import { Field,Notice } from "@/components/ui/controls";

export function InviteForm({roles}:{roles:{id:string;label:string}[]}){
  const [state,action,pending]=useActionState(invite,{});
  return <form className="card panel stack" action={action}>
    <h2>Invite a member</h2>
    <Field label="Email address"><input type="email" name="email" required maxLength={254}/></Field>
    <Field label="Role"><select name="role" defaultValue="member">{roles.map((role)=><option value={role.id} key={role.id}>{role.label}</option>)}</select></Field>
    <Button disabled={pending}>Generate invitation</Button>
    <Notice text={state.text}/>
    {state.code&&<Field label="Send this one-time code to the invitee. They sign in with their invited Google or Microsoft address."><input readOnly value={state.code} onFocus={(event)=>event.target.select()}/></Field>}
  </form>;
}
