"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CalendarDays, ClipboardCheck, House, LayoutGrid, Menu, Settings2, Shield, UsersRound, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Brand } from "./brand";

const links = [
  { href: "/", title: "Overview", icon: House },
  { href: "/tasks", title: "My Tasks", icon: ClipboardCheck },
  { href: "/calendar", title: "Calendar", icon: CalendarDays },
  { href: "/members", title: "Members", icon: UsersRound },
];

export default function Navigation({ children, chapter, name, role, officer, admin, unread = 0, preview = false }: {
  children: ReactNode; chapter?: string; name: string; role: string; officer: boolean; admin: boolean; unread?: number; preview?: boolean;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!preview && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, [preview]);
  const active = (href: string) => preview ? href === "/" : href === "/" ? pathname === href : pathname.startsWith(href);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const primaryLinks = [...links, ...(officer ? [{ href: "/officer", title: "Officer Dashboard", icon: LayoutGrid }] : []),
    ...(admin ? [{ href: "/admin", title: "Administration", icon: Shield }] : [])];
  return <div className="app-shell">
    {open && <button className="nav-scrim" aria-label="Close navigation" onClick={() => setOpen(false)} />}
    <aside id="chapter-navigation" className={open ? "sidebar is-open" : "sidebar"}>
      <div className="sidebar-brand"><Brand chapter={chapter} /><button className="icon-button mobile-only" aria-label="Close navigation" onClick={() => setOpen(false)}><X size={20}/></button></div>
      <nav aria-label="Chapter navigation">
        {primaryLinks.map(({ href, title, icon: Icon }) => preview
          ? <span key={href} className={active(href) ? "nav-link active" : "nav-link dim"}><Icon size={19}/>{title}</span>
          : <Link key={href} href={href} onClick={() => setOpen(false)} className={active(href) ? "nav-link active" : "nav-link"} aria-current={active(href) ? "page" : undefined}><Icon size={19}/>{title}</Link>)}
      </nav>
      <div className="sidebar-footer">
        {!preview && <Link className="nav-link" href="/settings" onClick={() => setOpen(false)}><Settings2 size={19}/>Settings</Link>}
        <div className="sidebar-account"><span className="avatar">{initials}</span><div><strong>{name}</strong><small>{role}</small></div></div>
      </div>
    </aside>
    <div className="main-shell">
      <header className="topbar">
        <div className="top-left">
          <button className="icon-button mobile-only" aria-label="Open navigation" aria-expanded={open} aria-controls="chapter-navigation" onClick={() => setOpen(true)}><Menu size={23}/></button>
          <span>{preview ? "Dashboard preview" : "Chapter Portal"}</span>
        </div>
        <div className="top-right">
          {!preview && <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="icon-button notification-icon"><Bell size={19}/>{unread > 0 && <i/>}</Link>}
          <span className="avatar top-avatar" aria-hidden="true">{initials}</span>
        </div>
      </header>
      <main id="content" className="content">{children}</main>
    </div>
  </div>;
}
