import type {Item,Snapshot,ReviewSale} from "./model";
import {salesRef} from "./sales-data";
export const kinds=["원본 유지","솔루션","하드웨어","유지보수","용역","기타"] as const;
export type Decision={link?:string;partner:string;kind:string;note:string;amount:number|null;reset:boolean};
export type Saved={sale_key:string;revision:number;decision:Decision;edited_at:string};
export type Entry={link:string;order:string;key:string;ref:string;date:string;name:string;code:string;buyer:string;original:string;partner:string;kind:string;note:string;reason:string;amount:number|null;product:number|null;service?:number|null;goods?:number|null;maintenance?:number|null;revision:number;changed:boolean;locked:boolean;stale:boolean;updated:string};
export function reconcile(report:Snapshot["report"],saved:Saved[],active?:Set<string>){
 const latest=new Map<string,Saved>();
 for(const d of saved)if((latest.get(d.sale_key)?.revision||0)<d.revision)latest.set(d.sale_key,d);
 const rows=report.rows.filter(r=>r.type!=="매출");
 const targets=new Map(rows.map(r=>[JSON.stringify([r.id,r.code,r.order||""]),r]));
 const orders=new Set(rows.filter(r=>r.type==="수주").map(r=>JSON.stringify([r.id,r.code,r.order])));
 const inv=new Set(rows.filter(r=>r.type==="영업기회").map(r=>JSON.stringify([r.id,r.code])));
 const sales=report.rows.filter(r=>r.type==="매출");
 const review:ReviewSale[]=[];
 const entries:Entry[]=[];
 const all:(Item|ReviewSale)[]=[...sales,...report.review||[]];
 const keyOf=(r:Item|ReviewSale)=>JSON.stringify([r.code,"id" in r?salesRef(r):r.ref]);
 const counts=new Map<string,number>();
 for(const r of all)counts.set(keyOf(r),(counts.get(keyOf(r))||0)+1);
 let modified=false;
 for(const r of all){
   const item="id" in r?r:null;
   const original=item?.id||"",key=keyOf(r),ref=item?salesRef(item):r.ref;
   const savedRow=latest.get(key),d=savedRow?.decision;
   const locked=!ref||ref==="—"||ref.startsWith("/")||counts.get(key)!==1||("reason" in r&&r.reason==="매출 코드 중복");
   const target=d?.link?targets.get(d.link):undefined;
   const staleLink=!!d?.link&&(!target||target.id!==d.partner);
   const stale=!!d&&!d.reset&&(staleLink||d.amount!==r.amount||!!(active&&d.partner&&!active.has(d.partner)));
   const use=!!d&&!d.reset&&!locked&&!stale;
   const partner=use?d.partner:original,kind=use?d.kind:kinds[0];
   const linked=use?target:undefined;
   const code=linked?.code||r.code,order=linked?linked.order:r.order;
   const hasOrder=!!order&&orders.has(JSON.stringify([partner,code,order]));
   const hasInventory=inv.has(JSON.stringify([partner,code]));
   entries.push({link:use?d.link||"":"",order:r.order||"",key,ref,date:r.date,name:r.name,code:r.code,buyer:r.buyer||"",original,partner,kind,note:d?.note||"",
    reason:partner?[!hasOrder?"수주":"",!hasInventory?"인벤토리":""].filter(Boolean).join("·"):("reason" in r?r.reason:"직접 해제"),
    amount:r.amount,product:r.product??null,service:r.service,goods:r.goods,maintenance:r.maintenance,revision:savedRow?.revision||0,changed:use,locked,stale,updated:savedRow?.edited_at||""});
   if(!use){if("id" in r)rows.push(r);else review.push(r);continue}
   modified=true;
   const split=kind===kinds[0]?{}:{product:kind==="솔루션"?r.amount:0,maintenance:kind==="유지보수"?r.amount:0,goods:kind==="하드웨어"?r.amount:0,service:kind==="용역"?r.amount:0};
   if(!partner){
     review.push({name:r.name,date:r.date,code:r.code,year:r.year,ref,buyer:r.buyer||"",amount:r.amount,product:r.product??null,maintenance:r.maintenance??null,hasInventory,hasOrder,reason:"직접 해제",...split});continue;
   }
   const base:Item=item||{id:partner,type:"매출",stage:"결재완료",name:r.name,client:"",year:r.year,date:r.date,amount:r.amount,product:r.product,code:r.code,order:r.order,ref:[r.order,ref].filter(Boolean).join(" · "),saleRef:ref,buyer:r.buyer,cb:0,viola:0,cmp:0,goods:r.goods,service:r.service,...("maintenance" in r?{maintenance:r.maintenance}:{})};
   rows.push({...base,...(linked?{code,order,name:linked.name,client:linked.client,ref:[order,ref].filter(Boolean).join(" · "),saleRef:ref,products:linked.products}:{}),id:partner,basis:"직접 확인"+(kind===kinds[0]?"":" · "+kind),...split});
 }
 if(modified){
   report.rows=rows;
   if(report.review||review.length)report.review=review;
   const audit=report.checks[1],included=rows.filter(r=>r.type==="매출");
   if(audit){
    audit.included=included.length;audit.excluded=audit.count-included.length;
    audit.inside=included.reduce((v,r)=>v+(r.amount??0),0);
    if(audit.original!=null)audit.outside=audit.original-audit.inside;
   }
 }
 return entries;
}
