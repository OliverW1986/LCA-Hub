import { cache } from "react";
import { redirect } from "next/navigation";
import { client, configured } from "./supabase";

export const session = cache(async () => {
  if (!configured()) redirect("/login");
  const db = await client();
  const { data, error } = await db.auth.getClaims();
  if (error || !data?.claims.sub) redirect("/login");
  return { db, claims: data.claims };
});

export const member = cache(async () => {
  const { db, claims } = await session();
  const { data, error } = await db.rpc("my_account");
  if (error) throw new Error("Unable to verify chapter membership");
  if (!data) redirect("/join");
  const account = data as { id: string; display_name: string; role: string; privileged: boolean; officer: boolean; admin: boolean };
  if (account.privileged && claims.aal !== "aal2") redirect("/mfa");
  return { db, account };
});

export async function officer(admin = false) {
  const context = await member();
  if (admin ? !context.account.admin : !context.account.officer) redirect("/");
  return context;
}
