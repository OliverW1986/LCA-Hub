import { passwordAuth } from "@/features/access/password";
import { Field } from "@/components/ui/controls";
import { PhoneField } from "@/components/ui/phone-field";
import { configured } from "@/server/supabase";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/controls";
import Link from "next/link";

export default async function Login({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return <>
    <h1>Chapter sign-in</h1>
    <p className="muted">Use the Google or Microsoft account associated with your chapter invitation.</p>
    <Notice text={(await searchParams).notice} />
    {configured() ? <form className="stack" method="post" action="/auth/start">
      <Button name="provider" value="google">Continue with Google</Button>
      <Button variant="secondary" name="provider" value="azure">Continue with Microsoft</Button>
    </form> : <p className="notice">Chapter sign-in is currently unavailable.</p>}
    {configured() && process.env.LCA_EMAIL_AUTH_ENABLED === "true" && <>
      <form className="stack" action={passwordAuth}>
        <Field label="Email"><input name="email" type="email" required autoComplete="email" /></Field>
        <Field label="Password"><input name="password" type="password" required autoComplete="current-password" /></Field>
        <Button variant="secondary" name="mode" value="signin">Sign in with email</Button>
      </form>
      {process.env.LCA_EMAIL_SIGNUP_ENABLED === "true" && <details><summary>Create an account</summary>
        <form className="stack" action={passwordAuth}>
          <p className="muted">Verify your email, then wait for a chapter administrator to approve access.</p>
          <Field label="Display name"><input name="name" required maxLength={90} autoComplete="name" /></Field>
          <PhoneField required />
          <Field label="Email"><input name="email" type="email" required autoComplete="email" /></Field>
          <Field label="Password (at least 12 characters)"><input name="password" type="password" minLength={12} maxLength={72} required autoComplete="new-password" /></Field>
          <Button name="mode" value="signup">Create account</Button>
        </form>
      </details>}
      <details><summary>Forgot password or need another verification email?</summary>
        <form className="stack" action={passwordAuth}>
          <Field label="Email"><input name="email" type="email" required autoComplete="email" /></Field>
          <Button variant="secondary" name="mode" value="recovery">Send password reset</Button>
          <Button variant="secondary" name="mode" value="resend">Resend verification</Button>
        </form>
      </details>
    </>}
    {process.env.CHAPTER_PREVIEW === "1" && <Link href="/preview">View the demonstration</Link>}
  </>;
}
