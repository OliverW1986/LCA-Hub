import { member } from "@/server/access";
import { Empty, Heading } from "@/components/ui/controls";

export default async function Members({ searchParams }: { searchParams: Promise<{ q?:string }> }) {
  const { db } = await member();
  const q = ((await searchParams).q ?? "").trim().slice(0,90).toLocaleLowerCase();
  const result = await db.from("members").select("id,display_name,member_roles(roles(label)),member_contacts(email,share_email)")
    .eq("listed",true).eq("status","active").order("display_name").limit(200);
  if (result.error) throw new Error("Directory unavailable");
  const people = result.data.filter((person) => person.display_name.toLocaleLowerCase().includes(q));
  return <>
    <Heading title="Members" description="Find chapter members and officers."/>
    <form className="row mb-4"><label className="field"><span>Search member names</span><input type="search" name="q" defaultValue={q}/></label><button className="button secondary self-end">Search</button></form>
    {!people.length && <Empty>No members matched your search.</Empty>}
    <div className="columns">{people.map((person) => {
      const roles = person.member_roles as unknown as { roles:{label:string} }[];
      const contact = person.member_contacts as unknown as { email:string;share_email:boolean } | null;
      return <article className="card panel stack" key={person.id}>
        <h2>{person.display_name}</h2><div className="row">{roles.map(({ roles }) => <span className="badge" key={roles.label}>{roles.label}</span>)}</div>
        {contact?.share_email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
      </article>;
    })}</div>
  </>;
}
