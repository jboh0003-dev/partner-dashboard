import {norm,type Item} from "./model";
import {hasBreakdown,type Project} from "./projects";

export type Mode="솔루션"|"유지보수"|"전체 매출";
export const modes:Mode[]=["솔루션","유지보수","전체 매출"];
export function products(p:Project){
 const r=p.inventory;
 const names=r?.products??[r?.cb?"CONTRABASS":"",r?.viola?"VIOLA":"",r?.cmp?"CMP":""].filter(Boolean);
 return names.length?names.join(" + "):"제품 미확인";
}
export function salesRef(s:Item){
 return s.ref.split(" · ").slice(1).join(" · ")||"—";
}
export type Line={item:Item;value:number|null};
export type SaleGroup={p:Project;lines:Line[];value:number|null;label:string;latest:string};
export function sum(lines:Line[]){
 return lines.some(x=>x.value!=null)?lines.reduce((n,x)=>n+(x.value??0),0):null;
}
export function analyze(projects:Project[],names:Map<string,string>,partner:string,year:string,mode:Mode,scope:string,term:string){
 const result:SaleGroup[]=[],candidates:Project[]=[];
 const q=norm(term);
 let unknown=0;
 for(const p of projects){
   if(!names.has(p.id)||(partner&&p.id!==partner)||(scope==="등록 사업"&&!p.inventory)||(scope==="미연결 사업"&&p.inventory))continue;
   const label=products(p);
   if(q&&![names.get(p.id)!,p.name,p.client,p.code,mode==="솔루션"?label:"",...p.sales.map(s=>s.buyer||"")].some(x=>norm(x).includes(q)))continue;
   const lines:Line[]=[];
   let possible=false;
   for(const item of p.sales){
     if(item.stage!=="결재완료"||(year&&item.year!==year))continue;
     if(mode==="유지보수"&&!hasBreakdown(item)){
       unknown++;
       if(/유지\s*(보수|관리)|(?:^|[^A-Z])M[ ./_-]?A(?:[^A-Z]|$)|maintenance/i.test(p.name))possible=true;
       continue;
     }
     const value=(mode==="솔루션"?item.product:mode==="유지보수"?item.maintenance:item.amount)??null;
     if(mode!=="전체 매출"&&!value)continue;
     lines.push({item,value});
   }
   if(possible&&!lines.length)candidates.push(p);
   if(!lines.length)continue;
   lines.sort((a,b)=>b.item.date.localeCompare(a.item.date));
   result.push({p,lines,value:sum(lines),label,latest:lines[0].item.date});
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
 return [...grouped].map(([id,lines])=>({id,count:lines.length,value:sum(lines)})).sort((a,b)=>(b.value??-Infinity)-(a.value??-Infinity));
}
