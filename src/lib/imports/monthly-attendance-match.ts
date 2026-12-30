import type { MonthlySession } from "../excel/parse-monthly-training-attendance";
export type MonthlyTraining = {id:string; training_name:string; product:string|null; product_name:string|null; training_type:string|null; start_date:string|null; training_year:number|null; training_month:number|null};
const norm=(v:unknown)=>String(v??"").toUpperCase().replace(/\s+/g,"");
function p(v:MonthlyTraining){return norm(v.product_name||v.product||v.training_name);}
const sales=(t:MonthlyTraining)=>/영업교육|세일즈/.test(t.training_name);
export function resolveMonthlySession(s:Pick<MonthlySession,"year"|"month"|"date"|"product"|"course">, trainings:MonthlyTraining[]) {
  if(!s.date&&!s.product) return {training:null,review:"교육일 또는 제품명이 확인되지 않았습니다."};
  const prefix=`${s.year}-${String(s.month).padStart(2,"0")}`;
  const relevant=trainings.filter(t=>(t.start_date?.startsWith(prefix)||t.training_year===s.year&&t.training_month===s.month)&&!(/기술파트너|QA|설치툴/.test(t.training_name+" "+t.training_type))&&sales(t)===(s.course==="영업교육"));
  const product=norm(s.product);
  const matching=relevant.filter(t=>!product||p(t)===product);
  const exact=s.date?matching.filter(t=>t.start_date===s.date):matching;
  if(exact.length===1) return {training:exact[0],review:""};
  if(exact.length>1) return {training:null,review:"같은 회차의 기존 교육이 여러 건입니다."};
  // Older records sometimes carry only the first of the month, not the actual day.
  const legacy=matching.filter(t=>!t.start_date||t.start_date===prefix+"-01");
  if(product&&matching.length===1&&legacy.length===1) return {training:legacy[0],review:""};
  if(matching.length>0) return {training:null,review:"같은 제품의 기존 회차와 날짜가 다릅니다. 회차 확인 필요"};
  if(!s.date||!product) return {training:null,review:"교육일 또는 제품명이 확인되지 않았습니다."};
  // A same-date record with incomplete product metadata may be the same session.
  if(relevant.some(t=>t.start_date===s.date && !t.product&&!t.product_name)) return {training:null,review:"제품 미기재 기존 회차가 있습니다."};
  return {training:null,review:""};
}
