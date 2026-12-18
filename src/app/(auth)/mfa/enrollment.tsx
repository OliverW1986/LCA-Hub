"use client";

import { useState, useTransition } from "react";
import { enrollMfa, verifyMfa } from "@/features/access/actions";
import { Field, Notice } from "@/components/ui/controls";

export default function Enrollment({ existing }: { existing?: string }) {
  const [enrollment, setEnrollment] = useState<Awaited<ReturnType<typeof enrollMfa>>>();
  const [pending, start] = useTransition();
  const factor = existing || enrollment?.id;
  return <div className="stack">
    <Notice text={enrollment?.error} />
    {enrollment?.secret && <div className="stack">
      {/* The QR is generated locally by Supabase and only shown during enrollment. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={enrollment.qr} width="180" height="180" alt="Scan with your authenticator app" />
      <p>If you cannot scan, enter this key in your authenticator.</p><code>{enrollment.secret}</code>
    </div>}
    {factor ? <form action={verifyMfa} className="stack">
      <input type="hidden" name="factor" value={factor} />
      <Field label="Authenticator code"><input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" /></Field>
      <button className="button primary">Verify</button>
    </form> : <button className="button primary" disabled={pending} onClick={() => start(async () => setEnrollment(await enrollMfa()))}>Set up authenticator</button>}
  </div>;
}
