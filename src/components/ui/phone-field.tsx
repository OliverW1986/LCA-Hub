import { phoneInputMaxLength } from "@/features/access/phone";
import { Field } from "./controls";

export function PhoneField({ value, required }: { value?: string | null; required?: boolean }) {
  return <Field label="Phone number">
    <input name="phone" type="tel" autoComplete="tel" maxLength={phoneInputMaxLength}
      placeholder="+1 202 555 0100" defaultValue={value ?? ""} required={required} />
  </Field>;
}
