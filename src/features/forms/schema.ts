import { z } from "zod";

export const kinds = ["short","long","number","date","checkbox","choice","multiple","file"] as const;
export const kindLabels: Record<typeof kinds[number],string> = {
  short:"Short text", long:"Long text", number:"Number", date:"Date", checkbox:"Checkbox",
  choice:"Single choice", multiple:"Multiple choice", file:"Attachment",
};

const fieldSchema=z.object({
  id:z.uuid(), label:z.string().trim().min(1).max(140), kind:z.enum(kinds), required:z.boolean(),
  options:z.array(z.string().trim().min(1).max(120)).max(40).optional(),
  when:z.object({fieldId:z.uuid(),equals:z.union([z.string(),z.number(),z.boolean()])}).optional(),
});

export const definitionSchema=z.object({version:z.literal(1), fields:z.array(fieldSchema).min(1).max(60)}).superRefine(({fields},ctx)=>{
  const previous=new Map<string,z.infer<typeof fieldSchema>>();
  fields.forEach((field,index)=>{
    const issue=(message:string)=>ctx.addIssue({code:"custom",message,path:["fields",index]});
    if(previous.has(field.id)) issue("Field IDs must be unique.");
    if (["choice","multiple"].includes(field.kind)&&(!field.options?.length||new Set(field.options).size!==field.options.length)) issue("Choice fields require distinct options.");
    if(field.when){
      const source=previous.get(field.when.fieldId);
      const expected=field.when.equals;
      const valid=source&&(source.kind==="number"?typeof expected==="number":
        source.kind==="checkbox"?typeof expected==="boolean":
        source.kind==="choice"?typeof expected==="string"&&source.options?.includes(expected):
        ["short","long","date"].includes(source.kind)&&typeof expected==="string");
      if(!valid) issue("A visibility rule must match an earlier field and its type.");
    }
    previous.set(field.id,field);
  });
});

export type Definition=z.infer<typeof definitionSchema>;
export type FormField=Definition["fields"][number];
export type Answer=string|number|boolean|string[];
export type Answers=Record<string,Answer>;

export function visibleAnswers(definition:Definition, answers:Answers) {
  const selected:Answers={};
  const fields:FormField[]=[];
  for(const field of definition.fields){
    if(field.when&&selected[field.when.fieldId]!==field.when.equals) continue;
    fields.push(field);
    const answer=answers[field.id];
    if(answer!==undefined&&answer!==""&&(!Array.isArray(answer)||answer.length)) selected[field.id]=answer;
  }
  return { fields, answers:selected };
}

export const answersSchema=z.record(z.uuid(),z.union([z.string().max(8000),z.number(),z.boolean(),z.array(z.string().max(120)).max(40)]));
