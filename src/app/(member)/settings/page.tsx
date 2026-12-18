import { member } from "@/server/access";
import { setProfile } from "@/features/operations/actions";
import { signOut } from "@/features/access/actions";
import { Field,Heading,Notice } from "@/components/ui/controls";
import { PushSettings } from "./push";

export default async function Settings({searchParams}:{searchParams:Promise<{notice?:string}>}){
  const {db,account}=await member();
  const profile=await db.from("members").select("listed,member_contacts(share_email)").eq("id",account.id).single();
  const contacts=profile.data?.member_contacts as unknown as {share_email:boolean}|undefined;
  return <><Heading title="Settings"/><div className="stack"><Notice text={(await searchParams).notice}/>
    <form className="card panel stack" action={setProfile}>
      <h2>Directory profile</h2><Field label="Display name"><input name="name" required maxLength={90} defaultValue={account.display_name}/></Field>
      <label className="check"><input name="listed" type="checkbox" defaultChecked={profile.data?.listed}/> List me in the member directory</label>
      <label className="check"><input name="share" type="checkbox" defaultChecked={contacts?.share_email}/> Share my email with listed members</label>
      <button className="button primary">Save profile</button>
    </form>
    {process.env.VAPID_PUBLIC_KEY&&<section className="card panel stack"><h2>Push notifications</h2><PushSettings publicKey={process.env.VAPID_PUBLIC_KEY}/></section>}
    <form action={signOut}><button className="button secondary">Sign out</button></form>
  </div></>;
}
