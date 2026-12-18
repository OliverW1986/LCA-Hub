const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export function centralInput(value: string) {
  const fields = Object.fromEntries(formatter.formatToParts(new Date(value)).map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
}
export function centralInstant(value: string | null): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new RangeError("Invalid chapter time.");
  const candidates = ["-05:00","-06:00"].map((offset) => new Date(value + offset));
  const match = candidates.find((candidate) => Number.isFinite(candidate.getTime()) && centralInput(candidate.toISOString()) === value);
  if (!match) throw new RangeError("That time does not exist in the chapter time zone.");
  // For repeated fall-back times, select the earlier occurrence.
  return match.toISOString();
}
