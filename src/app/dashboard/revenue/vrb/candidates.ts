import {norm,type Item} from "@/lib/cxms/model";
import {isApprovedSale,saleWithinCutoff} from "@/lib/cxms/sales-policy";
import type {Row} from "./gateway";
export type CxmsGroup={code:string;name:string;client:string;names:string[];expected:number|null;sales:number|null};
export type VrbLinks={approved:Record<string,string>;rejected:string[]};
export type Candidate={vrbNo:string;vrbCode:string;vrbName:string;client:string;cxmsCode:string;cxmsName:string;partners:string[];similarity:number};
const clean=(s:string)=>norm(s).replace(/[^0-9a-z가-힣]/g,"");
function grams(s:string){const v=clean(s),out=new Set<string>();for(let i=0;i<v.length-1;i++)out.add(v.slice(i,i+2));return out}
export function similarity(a:string,b:string){
 const x=grams(a),y=grams(b);if(!x.size||!y.size)return clean(a)===clean(b)?1:0;
 let hit=0;for(const g of x)if(y.has(g))hit++;
 return 2*hit/(x.size+y.size);
}
const year=(code:string)=>{const m=code.match(/-(\d{2})-/);return m?2000+Number(m[1]):null};
function markers(name:string){
 return {years:new Set(name.match(/20\d{2}/g)||[]),rounds:new Set(name.match(/\d+\s*차/g)?.map(v=>v.replace(/\s/g,""))||[])};
}
function markerConflict(a:string,b:string){
 const x=markers(a),y=markers(b);
 const differs=(s:Set<string>,t:Set<string>)=>s.size>0&&t.size>0&&![...s].some(v=>t.has(v));
 return differs(x.years,y.years)||differs(x.rounds,y.rounds);
}
export const candidateKey=(vrbNo:string,cxmsCode:string)=>vrbNo+"|"+cxmsCode;
export function vrbCandidates(rows:Row[],groups:CxmsGroup[],links:VrbLinks):Candidate[]{
 const codes=new Set(groups.map(g=>g.code)),rejected=new Set(links.rejected),out:Candidate[]=[];
 for(const r of rows){
  if(!r.code||codes.has(r.code)||links.approved[r.no]||!clean(r.client))continue;
  for(const g of groups){
   if(clean(r.client)!==clean(g.client)||markerConflict(r.name,g.name))continue;
   const vy=year(r.code),cy=year(g.code);
   if(vy==null||cy==null||Math.abs(vy-cy)>1)continue;
   const sim=similarity(r.name,g.name);
   if(sim<0.65||rejected.has(candidateKey(r.no,g.code)))continue;
   out.push({vrbNo:r.no,vrbCode:r.code,vrbName:r.name,client:r.client,cxmsCode:g.code,cxmsName:g.name,partners:g.names,similarity:sim});
  }
 }
 return out.sort((a,b)=>b.similarity-a.similarity).slice(0,50);
}
export function readLinks(records:any):VrbLinks{
 const raw=records?.links;
 return {approved:raw?.approved&&typeof raw.approved==="object"?raw.approved:{},rejected:Array.isArray(raw?.rejected)?raw.rejected.filter((v:unknown)=>typeof v==="string"):[]};
}

// VRB 대조용 CXMS 재집계. 매출은 공용 정책(결재완료·기준일 이내·금액 있는 건)만 합산한다.
export function groupCxmsForVrb(rows:Item[],names:Map<string,string>,today:string):CxmsGroup[]{
 const groups=new Map<string,CxmsGroup>();
 for(const r of rows){
  if(!r.code||r.type==="수주")continue;
  if(r.type==="매출"&&(!isApprovedSale(r)||!saleWithinCutoff(r,today)))continue;
  const g=groups.get(r.code)??{code:r.code,name:r.name,client:r.client,names:[] as string[],expected:null,sales:null};
  if(!g.name)g.name=r.name; if(!g.client)g.client=r.client;
  const n=names.get(r.id); if(n&&!g.names.includes(n))g.names.push(n);
  if(r.type==="영업기회")g.expected=r.amount;
  if(r.type==="매출"&&r.amount!=null)g.sales=(g.sales??0)+r.amount;
  groups.set(r.code,g);
 }
 return [...groups.values()];
}
