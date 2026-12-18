import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export function complete(result: { error: { code?: string; message: string } | null }, path: string) {
  if (result.error) {
    const message = result.error.code === "P0001" ? result.error.message : "The change could not be saved. Check your entries and try again.";
    redirect(path + (path.includes("?") ? "&" : "?") + "notice=" + encodeURIComponent(message));
  }
  revalidatePath("/", "layout");
  redirect(path);
}

export const chapterDate = (value: string, options?: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", ...(options ?? { dateStyle: "medium", timeStyle: "short" }) }).format(new Date(value));

