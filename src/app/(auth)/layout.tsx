import type { ReactNode } from "react";
import { Brand } from "@/components/shell/brand";

export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <main className="auth-layout"><div className="auth-card"><Brand />{children}</div></main>;
}
