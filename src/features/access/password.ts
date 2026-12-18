"use server";

import { redirect } from "next/navigation";
import { client, configured } from "@/server/supabase";
import { session } from "@/server/access";
import { normalizePhone, phoneError } from "./phone";

function notice(path: string, message: string): never {
  redirect(path + "?notice=" + encodeURIComponent(message));
}
const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export async function passwordAuth(form: FormData) {
  if (!configured() || process.env.LCA_EMAIL_AUTH_ENABLED !== "true") redirect("/login");
  const mode = text(form, "mode");
  const email = text(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || email.length > 254) notice("/login", "Enter a valid email address.");
  const db = await client();
  if (mode === "signup") {
    if (process.env.LCA_EMAIL_SIGNUP_ENABLED !== "true") notice("/login", "New email accounts are paused.");
    const name = text(form, "name");
    if (!name || name.length > 90 || password.length < 12 || password.length > 72) {
      notice("/login", "Enter a name and a password between 12 and 72 characters.");
    }
    const phone = normalizePhone(form.get("phone"));
    if (!phone) notice("/login", phoneError);
    const { error } = await db.auth.signUp({ email, password, options: { data: { display_name: name, chapter_phone: phone } } });
    if (error && !["user_already_exists", "email_exists"].includes(error.code ?? "")) {
      notice("/login", "Could not send verification. Check your email address and try again later.");
    }
    notice("/login", "If this address can register, check your inbox for a verification email.");
  }
  if (mode === "resend") {
    await db.auth.resend({ type: "signup", email });
    notice("/login", "If verification is pending, check your inbox for a new email.");
  }
  if (mode === "recovery") {
    const { data } = await db.rpc("chapter_password_recovery_allowed", { p_email: email });
    if (data === true) await db.auth.resetPasswordForEmail(email);
    notice("/login", "If this address has a password account, check your inbox for recovery instructions.");
  }
  if (mode !== "signin" || !password || password.length > 72) redirect("/login");
  const { data, error } = await db.auth.signInWithPassword({ email, password });
  if (error) notice("/login", error.code === "email_not_confirmed"
    ? "Verify your email before signing in."
    : "Email or password was incorrect.");
  if (data.user?.app_metadata.provider !== "email" || !data.user.email_confirmed_at) {
    await db.auth.signOut({ scope: "local" });
    notice("/login", "Use the original sign-in method for this account.");
  }
  const { error: requestError } = await db.rpc("chapter_request_access");
  if (requestError) notice("/join", "Your access request could not be saved. Sign out and try again.");
  redirect("/");
}

export async function verifyEmail(form: FormData) {
  if (!configured() || process.env.LCA_EMAIL_AUTH_ENABLED !== "true") redirect("/login");
  const hash = text(form, "token_hash");
  const type = text(form, "type");
  if (!hash || hash.length > 256 || (type !== "email" && type !== "recovery")) redirect("/login");
  const password = String(form.get("password") ?? "");
  if (type === "recovery" && (password.length < 12 || password.length > 72)) {
    notice("/login", "Request a new recovery email and choose a password between 12 and 72 characters.");
  }
  const db = await client();
  const { data, error } = await db.auth.verifyOtp({ token_hash: hash, type });
  if (error) notice("/login", "This email link is invalid or expired. Request a new email.");
  if (data.user?.app_metadata.provider !== "email" || !data.user.email_confirmed_at) {
    await db.auth.signOut({ scope: "local" });
    notice("/login", "Use the original sign-in method for this account.");
  }
  if (type === "recovery") {
    const updated = await db.auth.updateUser({ password });
    await db.auth.signOut({ scope: "local" });
    notice("/login", updated.error ? "Could not update your password. Request a new recovery email." : "Password updated. Sign in with your new password.");
  }
  const { error: requestError } = await db.rpc("chapter_request_access");
  if (requestError) notice("/join", "Email verified. Sign in with your password to retry your access request.");
  redirect("/");
}

export async function retryAccessRequest() {
  const { db } = await session();
  const { error } = await db.rpc("chapter_request_access");
  if (error) notice("/join", "Your access request could not be saved.");
  redirect("/");
}
