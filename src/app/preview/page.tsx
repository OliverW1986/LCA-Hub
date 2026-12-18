import { notFound } from "next/navigation";
import Navigation from "@/components/shell/navigation";
import { Dashboard } from "@/features/operations/dashboard";

function date(days: number) {
  const value = new Date();
  value.setUTCDate(value.getUTCDate() + days);
  value.setUTCHours(23, 30, 0, 0);
  return value.toISOString();
}
function doc(text: string) {
  return { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

export const dynamic = "force-dynamic";

export default function Preview() {
  if (process.env.CHAPTER_PREVIEW !== "1") notFound();
  return <Navigation preview name="Alex Morgan" role="Member" officer admin={false}>
    <Dashboard preview name="Alex Morgan" taskCount={2} eventCount={3} memberCount={82}
      announcements={[
        { id: "1", title: "Chapter meeting this Sunday", publish_at: date(-1), body_doc: doc("We’ll review the upcoming service schedule and vote on spring event dates. Please bring any committee updates.") },
        { id: "2", title: "Volunteer sign-ups are open", publish_at: date(-3), body_doc: doc("Help with the campus cleanup or sign up for a shift at the community food pantry. Choose a time that works for you.") },
      ]}
      events={[
        { id: "1", title: "Weekly chapter meeting", starts_at: date(2), location: "Chapter house", kind: "Meeting" },
        { id: "2", title: "Campus cleanup", starts_at: date(5), location: "Havener Center", kind: "Service" },
        { id: "3", title: "Officer planning meeting", starts_at: date(7), location: "Chapter house", kind: "Meeting" },
      ]}
      tasks={[
        { id: "1", title: "Submit your availability", due_at: date(3) },
        { id: "2", title: "Complete kitchen duty", due_at: date(6) },
      ]}/>
  </Navigation>;
}
