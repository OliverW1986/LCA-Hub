import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, CheckSquare2, Megaphone, UsersRound } from "lucide-react";
import { chapterDate } from "@/server/data";
import { RichText } from "@/features/communications/rich-text";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/controls";

export type Announcement = { id: string; title: string; body_doc: unknown; publish_at: string };
export type ChapterEvent = { id: string; title: string; starts_at: string; location: string; kind: string };
export type DashboardTask = { id: string; title: string; due_at: string | null };

export function Dashboard({ name, announcements, events, tasks, memberCount, taskCount, eventCount, onDuty, preview = false }: {
  name: string; announcements: Announcement[]; events: ChapterEvent[]; tasks: DashboardTask[];
  memberCount: number; taskCount: number; eventCount: number; onDuty?: ReactNode; preview?: boolean;
}) {
  const stats = [
    { title: "Open tasks", count: taskCount, icon: CheckSquare2, href: "/tasks", color: "lavender" },
    { title: "Upcoming events", count: eventCount, icon: CalendarDays, href: "/calendar", color: "gold" },
    { title: "Directory members", count: memberCount, icon: UsersRound, href: "/members", color: "green" },
  ];
  return <div className="dashboard">
    <section className="welcome">
      <div className="welcome-content">
        <p>{chapterDate(new Date().toISOString(), { weekday: "long", month: "long", day: "numeric" })}</p>
        <h1>Welcome, {name.split(" ")[0]}.</h1>
        <span>Here’s what’s happening around the chapter.</span>
        {!preview && <Button asChild variant="hero"><Link href="/calendar">View calendar <ArrowRight size={17}/></Link></Button>}
      </div>
      <div className="hero-pattern" aria-hidden="true"><b>Λ</b><b>Χ</b><b>Α</b></div>
    </section>
    {onDuty}
    <section className="stats-grid" aria-label="Chapter summary">
      {stats.map(({ title, count, icon: Icon, href, color }) => {
        const contents = <><span className={`stat-icon ${color}`}><Icon size={22}/></span><span><strong>{count}</strong><small>{title}</small></span>{!preview && <ArrowRight className="stat-arrow" size={17}/>}</>;
        return preview ? <div className="card stat" key={href}>{contents}</div> : <Link href={href} className="card stat" key={href}>{contents}</Link>;
      })}
    </section>
    <div className="dashboard-grid">
      <section className="card section-card">
        <div className="card-heading"><h2><Megaphone size={19}/> Announcements</h2></div>
        {announcements.length === 0 && <Empty>No chapter announcements yet.</Empty>}
        {announcements.map((item) => <article className="announcement" key={item.id}>
          <time dateTime={item.publish_at}>{chapterDate(item.publish_at, { month: "short", day: "numeric" })}</time>
          <h3>{preview ? item.title : <Link href={`/announcements/${item.id}`}>{item.title}</Link>}</h3>
          <div className="announcement-summary"><RichText doc={item.body_doc}/></div>
        </article>)}
      </section>
      <div className="stack">
        <section className="card section-card">
          <div className="card-heading"><h2><CalendarDays size={19}/> Upcoming events</h2>{!preview && <Link href="/calendar">Calendar <ArrowRight size={15}/></Link>}</div>
          {events.length === 0 && <Empty>No upcoming events.</Empty>}
          {events.map((event) => <article className="calendar-row" key={event.id}>
            <span className="date-block"><small>{chapterDate(event.starts_at, { month: "short" })}</small><b>{chapterDate(event.starts_at, { day: "numeric" })}</b></span>
            <div><strong>{preview ? event.title : <Link href={`/calendar#${event.id}`}>{event.title}</Link>}</strong><p className="muted">{chapterDate(event.starts_at, { hour: "numeric", minute: "2-digit" })}{event.location && ` · ${event.location}`}</p></div>
          </article>)}
        </section>
        <section className="card section-card">
          <div className="card-heading"><h2><CheckSquare2 size={19}/> My tasks</h2>{!preview && <Link href="/tasks">All tasks <ArrowRight size={15}/></Link>}</div>
          {tasks.length === 0 && <Empty>You’re caught up.</Empty>}
          {tasks.map((task) => <article className="task-summary" key={task.id}>
            <span className="task-circle"/><div><strong>{task.title}</strong>{task.due_at && <p className="muted">Due {chapterDate(task.due_at, { month: "short", day: "numeric" })}</p>}</div>
          </article>)}
        </section>
      </div>
    </div>
  </div>;
}
