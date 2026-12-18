import type { ReactNode } from "react";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
export function Notice({ text }: { text?: string }) {
  return text ? <p className="notice" role="status">{text}</p> : null;
}
export function Heading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <header className="page-heading"><div><h1>{title}</h1>{description && <p className="muted">{description}</p>}</div>{action}</header>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty muted">{children}</p>;
}
