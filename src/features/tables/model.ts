export type Value=string|number|boolean|null;
export type Column={
  id:string; label:string; type:"text"|"number"|"date"|"boolean"|"choice"|"formula"; position:number;
  constraints_json:{options?:string[]}; formula_json:{op:"+"|"-"|"*"|"/";left:string;right:string}|null;
};
export type Row={id:string;revision:number;values:Record<string,Value>};
export type View={id:string;name:string;config_json:{search?:string;sort?:{id:string;desc:boolean}[]}};

export function calculate(columns:Column[], values:Record<string,Value>) {
  const output={...values};
  for(const column of columns){
    const formula=column.formula_json;
    if(!formula)continue;
    const left=output[formula.left],right=output[formula.right];
    let result=null;
    if(typeof left==="number"&&typeof right==="number"){
      switch(formula.op){
        case "+":result=left+right;break;
        case "-":result=left-right;break;
        case "*":result=left*right;break;
        case "/":result=right===0?null:left/right;break;
      }
    }
    output[column.id]=result!==null&&Number.isFinite(result)?result:null;
  }
  return output;
}
