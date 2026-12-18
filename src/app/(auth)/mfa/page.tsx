import { session } from "@/server/access";
import { signOut } from "@/features/access/actions";
import { Notice } from "@/components/ui/controls";
import Enrollment from "./enrollment";

export default async function Mfa({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { db } = await session();
  const { data } = await db.auth.mfa.listFactors();
  return <>
    <h1>Verify your sign-in</h1>
    <p className="muted">Officer and administrator accounts require an authenticator app.</p>
    <Notice text={(await searchParams).notice} />
    <Enrollment existing={data?.totp.find((factor) => factor.status === "verified")?.id} />
    <form action={signOut}><button className="button secondary">Sign out</button></form>
  </>;
}
