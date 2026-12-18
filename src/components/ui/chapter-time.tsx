"use client";

import { useState } from "react";
import { Field } from "./controls";

export function ChapterTime({ label, name, required, initial = "" }: { label: string; name: string; required?: boolean; initial?: string }) {
  const [value,setValue] = useState(initial.slice(0,16));
  return <Field label={label + " (Central time)"}>
    <input type="datetime-local" name={name} value={value} onChange={(event) => setValue(event.target.value)} required={required}/>
  </Field>;
}
