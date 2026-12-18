"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { client } from "@/server/supabase";
import { member, session } from "@/server/access";
import { complete } from "@/server/data";
import { normalizePhone, phoneError } from "./phone";

export async function signOut() {
  const db = await client();
  const { error } = await db.auth.signOut({ scope: "local" });
  if (error) redirect("/settings?notice=Sign-out%20failed.%20Try%20again.");
  (await cookies()).delete("chapter-invite");
  (await cookies()).delete("chapter-google");
  redirect("/login");
}

export async function redeem(form: FormData) {
  const { db } = await session();
  const phone = normalizePhone(form.get("phone"));
  if (!phone) redirect("/join?notice=" + encodeURIComponent(phoneError));
  const jar = await cookies();
  const token = String(form.get("token") || jar.get("chapter-invite")?.value || "").trim();
  const result = await db.rpc("chapter_redeem", { p_token: token, p_name: String(form.get("name") ?? ""), p_phone: phone });
  if (result.error || result.data !== true) {
    redirect("/join?notice=" + encodeURIComponent("That invitation is unavailable, incorrect, or temporarily locked. Check your code and signed-in email."));
  }
  jar.delete("chapter-invite");
  complete(result, "/");
}

export async function setPhone(form: FormData) {
  const { db } = await member();
  const input = form.get("phone");
  const phone = normalizePhone(input);
  if (!phone && input !== "") redirect("/settings?notice=" + encodeURIComponent(phoneError));
  complete(await db.rpc("chapter_set_phone", { p_phone: phone }), "/settings");
}

export async function verifyMfa(form: FormData) {
  const { db } = await session();
  const factorId = String(form.get("factor") ?? "");
  const code = String(form.get("code") ?? "").trim();
  if (!/^\d{6}$/.test(code)) redirect("/mfa?notice=Enter%20a%20six-digit%20code.");
  const { error } = await db.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) redirect("/mfa?notice=The%20code%20could%20not%20be%20verified.");
  redirect("/");
}

export async function enrollMfa() {
  const { db } = await session();
  const { data: factors } = await db.auth.mfa.listFactors();
  if (!factors || factors.totp.length > 0) return { error: "Use an existing authenticator." };
  for (const factor of factors.all) {
    if (factor.factor_type === "totp" && factor.status === "unverified") await db.auth.mfa.unenroll({ factorId: factor.id });
  }
  const { data, error } = await db.auth.mfa.enroll({ factorType: "totp", issuer: "Lambda Chi Alpha", friendlyName: "Chapter authenticator" });
  if (error || !data) return { error: "The authenticator could not be set up." };
  return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}
