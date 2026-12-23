import {norm,type Item} from "./model";
import {hasBreakdown,type Project} from "./projects";
import {sumNullable} from "./amounts";
import {isApprovedSale,isCountableSaleValue,saleValue} from "./sales-policy";

export type Mode="솔루션"|"유지보수"|"전체 매출";
export const modes:Mode[]=["전체 매출","솔루션","유지보수"];
export function products(p:Project){
 const r=p.inventory;
 const names=r?.products??p.sales.find(x=>x.products)?.products??[r?.cb?"CONTRABASS":"",r?.viola?"VIOLA":"",r?.cmp?"CMP":""].filter(Boolean);
 return names.length?names.join(" + "):"제품 미확인";
}
export function salesRef(s:Item){
 return s.saleRef||s.ref.split(" · ").slice(1).join(" · ")||(!s.order?s.ref:"")||"—";
}
export function missing(p:Project,s:Item){
 const order=!!s.order&&p.orders.some(o=>o.order===s.order);
 return p.inventory?(order?"":"수주 미연결"):(order?"인벤토리 미연결":"모두 미연결");
}
export function matches(scope:string,reason:string){
 return scope==="미연결"?!!reason:scope==="연결 완료"?!reason:
  scope==="수주 미연결"||scope==="인벤토리 미연결"?reason===scope||reason==="모두 미연결":true;
}
export type Line={item:Item;value:number|null};
export type SaleGroup={p:Project;lines:Line[];value:number|null;label:string;latest:string};
export function analyze(projects:Project[],names:Map<string,string>,partner:string,year:string,mode:Mode,scope:string,term:string){
 const result:SaleGroup[]=[],candidates:Project[]=[];
 const q=norm(term);
 let unknown=0;
 for(const p of projects){
   if(partner&&p.id!==partner)continue;
   const label=products(p);
   if(q&&![names.get(p.id)||"기존 파트너",p.name,p.client,p.code,mode==="솔루션"?label:"",...p.sales.flatMap(s=>[s.buyer||"",s.order||"",salesRef(s)])].some(x=>norm(x).includes(q)))continue;
   const lines:Line[]=[];
   let possible=false;
   for(const item of p.sales){
     if(!isApprovedSale(item)||(year&&year!=="전체"&&item.year!==year)||!matches(scope,missing(p,item)))continue;
     if(mode==="유지보수"&&!hasBreakdown(item)){
       unknown++;
       if(/유지\s*(보수|관리)|(?:^|[^A-Z])M[ ./_-]?A(?:[^A-Z]|$)|maintenance/i.test(p.name))possible=true;
       continue;
     }
     const value=saleValue(item,mode);
     if(!isCountableSaleValue(value,mode))continue;
     lines.push({item,value});
   }
   if(possible&&!lines.length)candidates.push(p);
   if(!lines.length)continue;
   lines.sort((a,b)=>b.item.date.localeCompare(a.item.date));
   result.push({p,lines,value:sumNullable(lines.map(x=>x.value)),label,latest:lines[0].item.date});
 }
 result.sort((a,b)=>b.latest.localeCompare(a.latest)||(b.value??0)-(a.value??0));
 return {result,candidates,unknown};
}
export function aggregate(groups:SaleGroup[],key:(g:SaleGroup)=>string){
 const grouped=new Map<string,Line[]>();
 for(const g of groups){
   const k=key(g);
   grouped.set(k,[...(grouped.get(k)??[]),...g.lines]);
 }
 return [...grouped].map(([id,lines])=>({id,count:lines.length,value:sumNullable(lines.map(x=>x.value))})).sort((a,b)=>(b.value??-Infinity)-(a.value??-Infinity));
}
