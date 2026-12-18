import { redirect } from "next/navigation";
import { verifyEmail } from "@/features/access/password";
import { Field } from "@/components/ui/controls";

export default async function ConfirmEmail({ searchParams }: { searchParams: Promise<{token_hash?:string; type?:string}> }) {
  const { token_hash, type } = await searchParams;
  if (process.env.LCA_EMAIL_AUTH_ENABLED !== "true" || !token_hash || (type !== "email" && type !== "recovery")) redirect("/login");
  return <>
    <h1>{type === "email" ? "Verify your email" : "Choose a new password"}</h1>
    <form className="stack" action={verifyEmail}>
      <input type="hidden" name="token_hash" value={token_hash} />
      <input type="hidden" name="type" value={type} />
      {type === "recovery" && <Field label="New password"><input name="password" type="password" minLength={12} maxLength={72} required autoComplete="new-password" /></Field>}
      <button className="button primary">{type === "email" ? "Verify email and request access" : "Update password"}</button>
    </form>
  </>;
}
