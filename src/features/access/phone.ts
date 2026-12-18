export const phoneInputMaxLength = 32;
export const phoneError = "Enter a 10-digit US or Canadian phone number, or include the international country code with +.";

export function normalizePhone(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string" || value.length > phoneInputMaxLength) return null;
  const compact = value.trim().replace(/[ ().-]/g, "");
  if (/^[2-9][0-9]{9}$/.test(compact)) return "+1" + compact;
  if (/^1[2-9][0-9]{9}$/.test(compact)) return "+" + compact;
  return /^\+[1-9][0-9]{7,14}$/.test(compact) ? compact : null;
}
