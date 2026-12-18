import { retryAccessRequest } from "@/features/access/password";
import { cookies } from "next/headers";
import { redeem, signOut } from "@/features/access/actions";
import { session } from "@/server/access";
import { Field, Notice } from "@/components/ui/controls";
import { PhoneField } from "@/components/ui/phone-field";

export default async function Join({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { db, claims } = await session();
  const metadata = claims.app_metadata as { provider?:string } | undefined;
  if (metadata?.provider === "email") {
    const { data, error } = await db.from("access_requests").select("status").eq("user_id",claims.sub).maybeSingle();
    const status = data?.status;
    return <>
      <h1>{status === "pending" ? "Pending approval" : status === "denied" ? "Access request declined" : status === "approved" ? "Chapter access unavailable" : "Request chapter access"}</h1>
      <Notice text={(await searchParams).notice} />
      <p className="muted">{status === "pending" ? "Your email is verified. A chapter administrator will review your request." : status ? "Contact a chapter administrator for help with your access." : "Submit your verified email for administrator review."}</p>
      {!status && !error && <form action={retryAccessRequest}><button className="button primary">Request access</button></form>}
      <form action={signOut}><button className="button secondary">Sign out</button></form>
    </>;
  }
  const hasToken = Boolean((await cookies()).get("chapter-invite"));
  return <>
    <h1>Accept your invitation</h1>
    <p className="muted">Signed in as {String(claims.email ?? "your invited account")}. If your access was suspended, contact a chapter administrator.</p>
    <Notice text={(await searchParams).notice} />
    <form action={redeem} className="stack">
      <Field label="Display name"><input name="name" required maxLength={90} autoComplete="name" /></Field>
      <PhoneField required />
      {!hasToken && <Field label="Six-character invitation code"><input name="token" required pattern="(?:[A-Za-z0-9]{6}|[0-9a-f]{64})" maxLength={64} autoCapitalize="characters" autoComplete="off" /></Field>}
      <button className="button primary">Join chapter</button>
    </form>
    <form action={signOut}><button className="button secondary">Sign out</button></form>
  </>;
}
