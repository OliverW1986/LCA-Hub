import test from "node:test";
import assert from "node:assert/strict";
import { centralInput,centralInstant } from "../src/server/chapter-time.ts";
import { mimeOf } from "../src/server/file-types.ts";
import { definitionSchema,visibleAnswers,type Definition } from "../src/features/forms/schema.ts";
import { calculate,type Column } from "../src/features/tables/model.ts";
import { csv } from "../src/server/csv.ts";
import { normalizePhone } from "../src/features/access/phone.ts";

test("phone numbers normalize to country code and digits", () => {
  assert.equal(normalizePhone("(202) 555-0100"), "+12025550100");
  assert.equal(normalizePhone("1 202 555 0100"), "+12025550100");
  assert.equal(normalizePhone("+44 20 7946 0958"), "+442079460958");
  for (const value of ["", "2025550100 ext 3", "+01234567890", "+1234567890123456", null]) {
    assert.equal(normalizePhone(value), null);
  }
});

const gate="7c1f6d10-1332-4d41-8788-e73a6f859001";
const text="7c1f6d10-1332-4d41-8788-e73a6f859002";

test("Central time converts summer, winter, and repeated fall-back times and rejects skipped times",()=>{
  assert.equal(centralInstant("2026-07-02T08:30"),"2026-07-02T13:30:00.000Z");
  assert.equal(centralInstant("2026-01-02T08:30"),"2026-01-02T14:30:00.000Z");
  assert.equal(centralInstant("2026-11-01T01:30"),"2026-11-01T06:30:00.000Z");
  assert.throws(()=>centralInstant("2026-03-08T02:30"),RangeError);
  assert.equal(centralInput("2026-01-02T14:30:00.000Z"),"2026-01-02T08:30");
});

test("form conditions must reference an earlier compatible field and hidden responses are discarded",()=>{
  const definition:Definition={version:1,fields:[
    {id:gate,label:"Include notes",kind:"checkbox",required:false},
    {id:text,label:"Notes",kind:"short",required:true,when:{fieldId:gate,equals:true}},
  ]};
  assert.equal(definitionSchema.safeParse(definition).success,true);
  assert.equal(definitionSchema.safeParse({...definition,fields:[...definition.fields].reverse()}).success,false);
  assert.deepEqual(visibleAnswers(definition,{[gate]:false,[text]:"previous"}).answers,{[gate]:false});
  assert.equal(visibleAnswers(definition,{[gate]:true,[text]:"visible"}).answers[text],"visible");
});

test("calculated cells propagate blanks and handle division by zero",()=>{
  const base=(id:string,position:number):Column=>({id,label:id,type:"number",position,constraints_json:{},formula_json:null});
  const columns=[base("a",1),base("b",2),{...base("c",3),type:"formula" as const,formula_json:{op:"/" as const,left:"a",right:"b"}}];
  assert.equal(calculate(columns,{a:6,b:2}).c,3);
  assert.equal(calculate(columns,{a:6,b:0}).c,null);
  assert.equal(calculate(columns,{a:6}).c,null);
});

test("attachment signatures and spreadsheet protections are enforced",()=>{
  assert.equal(mimeOf(new TextEncoder().encode("%PDF-1.7")),"application/pdf");
  assert.equal(mimeOf(new TextEncoder().encode("<script>")) ,null);
  assert.equal(csv([["=1+1","two \"quotes\"",42]]),"\"'=1+1\",\"two \"\"quotes\"\"\",\"42\"");
});

test("shift date ranges follow selected weekdays and include both endpoints", async () => {
  const { shiftDates } = await import("../src/features/shifts/model.ts");
  assert.deepEqual(shiftDates("2026-03-06","2026-03-10",[0,5]),["2026-03-06","2026-03-08"]);
  assert.deepEqual(shiftDates("2026-03-10","2026-03-06",[0,5]),[]);
});

test("shift coverage respects date overrides, active assignees and dates with no shift needed", async () => {
  const { roleCoverage, shiftCoverage } = await import("../src/features/shifts/model.ts");
  const roles = [{ label: "Driver", required: 2 }, { label: "Monitor", required: 1 }];
  const active = new Set(["member-a"]);
  const shift = { day: "2026-11-01", status: "published" as const, required: [null, 0], members: [["member-a", "inactive"], []] };
  assert.equal(shiftCoverage(shift, roles, active), "Needs 1 Driver");
  assert.deepEqual(roleCoverage(shift, roles, active), [
    { role: "Driver", required: 2, assigned: 1, open: 1 },
    { role: "Monitor", required: 0, assigned: 0, open: 0 },
  ]);
  assert.deepEqual(roleCoverage({ ...shift, status: "not_needed" }, roles, active)[0],
    { role: "Driver", required: 0, assigned: 0, open: 0 });
  assert.equal(shiftCoverage({ ...shift, required: [1, 0] }, roles, active), "Covered");
  assert.equal(shiftCoverage({ ...shift, status: "not_needed" }, roles, active), "No shift needed");
});
