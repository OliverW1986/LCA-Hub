import { Empty, Heading } from "@/components/ui/controls";
import { member } from "@/server/access";
import { chapterDate } from "@/server/data";

type PersonalShift = { id: string; name: string; starts_at: string; ends_at: string; roles: string[] };

export default async function MyShifts() {
  const { db } = await member();
  const { data, error } = await db.rpc("chapter_my_shifts");
  if (error) throw new Error("Your shifts could not be loaded");
  const shifts = data as PersonalShift[];
  return <>
    <Heading title="My shifts"/>
    <div className="stack">
      {!shifts.length && <Empty>No upcoming or active shifts.</Empty>}
      {shifts.map((shift) => <article className="card panel stack" key={shift.id} id={shift.id}>
        <h2>{shift.name}</h2>
        <p>{shift.roles.join(", ")}</p>
        <p>{chapterDate(shift.starts_at)} to {chapterDate(shift.ends_at)} Central</p>
      </article>)}
    </div>
  </>;
}
