import type { ReactNode } from "react";
import Navigation from "@/components/shell/navigation";
import { member } from "@/server/access";

export const dynamic = "force-dynamic";

export default async function MemberLayout({ children }: { children: ReactNode }) {
  const { db, account } = await member();
  const [inbox, chapter] = await Promise.all([
    db.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    db.from("chapter_settings").select("chapter_name").maybeSingle(),
  ]);
  return <Navigation name={account.display_name} role={account.role} officer={account.officer} admin={account.admin} unread={inbox.count ?? 0} chapter={chapter.data?.chapter_name}>{children}</Navigation>;
}
