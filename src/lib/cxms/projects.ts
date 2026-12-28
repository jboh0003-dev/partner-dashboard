import {norm,isApprovedOrder,type Item,type VrbLink} from "./model";
import {sumAmounts} from "./amounts";
import {isApprovedSale} from "./sales-policy";

export const groups=["전체","솔루션","유지보수","혼합","기타·미분류"] as const;
export type Group=typeof groups[number];
export type Project={
  key:string; id:string; code:string; name:string; client:string;
  // vrb: undefined = VRB snapshot not checked, "" = checked but unmatched,
  // otherwise the linked VRB number(s). Set on rows by vrbIndex (page.tsx).
  vrb?:string; vrbLinks?:VrbLink[]; noOrder:boolean;
  inventory?:Item; orders:Item[]; sales:Item[]; category:Group; reason:string;
};
export const hasBreakdown=(i:Item)=>Object.prototype.hasOwnProperty.call(i,"maintenance");
const nonzero=(n:number|null|undefined)=>n!=null && n!==0;
const maintenanceLabel=/유지\s*(보수|관리)|(?:^|[^A-Z])M[ ./_-]?A(?:[^A-Z]|$)|maintenance/i;
const solutionLabel=/솔루션|라이[선센]스|licen[cs]e/i;

function classify(p:Project){
  const all=[...(p.inventory?[p.inventory]:[]),...p.orders,...p.sales];
  const types=all.map(r=>r.businessType||"").filter(Boolean);
  const reasons:string[]=[];
  const maintenance=all.some(r=>nonzero(r.maintenance));
  const product=nonzero(p.inventory?.amount)||all.some(r=>nonzero(r.product));
  if(maintenance)reasons.push("유지보수 금액");
  if(product)reasons.push("제품 금액");
  const isMaintenance=maintenance||types.some(t=>maintenanceLabel.test(t));
  const isSolution=product||types.some(t=>solutionLabel.test(t));
  if(isMaintenance&&!maintenance)reasons.push("유지보수 유형");
  if(isSolution&&!product)reasons.push("솔루션 유형");
  const useName=!all.every(hasBreakdown)||(!isMaintenance&&!isSolution);
  const labelM=useName&&maintenanceLabel.test(p.name);
  const labelS=useName&&solutionLabel.test(p.name);
  if(labelM&&!isMaintenance)reasons.push("사업명에 유지보수·유지관리·MA 표기");
  if(labelS&&!isSolution)reasons.push("사업명에 솔루션·라이선스 표기");
  const m=isMaintenance||labelM, s=isSolution||labelS;
  p.category=m&&s?"혼합":m?"유지보수":s?"솔루션":"기타·미분류";
  p.reason=reasons.join(" · ")||"사업 유형 확인 필요";
}

// Start with every registered inventory project, including ones with no order.
// Sales may exist independently of an inventory entry or order. Keep the assigned partner.
export function buildProjects(rows:Item[]){
  const inventory=new Map<string,Project>(),projects=new Map<string,Project>(),orders=new Map<string,Project>();
  function add(row:Item){
    const key=JSON.stringify([row.id,row.code]);
    const project:Project={key,id:row.id,code:row.code,name:row.name,client:row.client,
      vrb:row.vrb,vrbLinks:row.vrbLinks,noOrder:false,orders:[],sales:[],category:"기타·미분류",reason:""};
    projects.set(key,project);
    return project;
  }
  for(const r of rows)if(r.type==="영업기회"){
    const p=add(r);p.inventory=r;inventory.set(r.code,p);
  }
  const orderKey=(r:Item)=>JSON.stringify([r.code,r.order]);
  for(const r of rows)if(isApprovedOrder(r)&&r.order){
    const p=inventory.get(r.code)??projects.get(JSON.stringify([r.id,r.code]))??add(r);
    if(p.vrb===undefined){p.vrb=r.vrb;p.vrbLinks=r.vrbLinks}
    p.orders.push({...r,id:p.id});orders.set(orderKey(r),p);
  }
  for(const r of rows)if(isApprovedSale(r)){
    const match=r.order?orders.get(orderKey(r)):undefined;
    const p=match?.id===r.id?match:projects.get(JSON.stringify([r.id,r.code]))??add(r);
    if(p.vrb===undefined){p.vrb=r.vrb;p.vrbLinks=r.vrbLinks}
    p.sales.push(r);
  }
  const output=Array.from(projects.values());
  for(const p of output){classify(p);p.noOrder=!!p.inventory&&p.orders.length===0}
  return output;
}

export function summarize(projects:Project[]){
  const inventory=projects.flatMap(p=>p.inventory?[p.inventory]:[]);
  const orders=projects.flatMap(p=>p.orders),sales=projects.flatMap(p=>p.sales);
  const linked=projects.filter(p=>p.orders.length>0);
  return {
    inventory,orders,sales,booked:sumAmounts(orders),realized:sumAmounts(sales),
    missing:orders.filter(r=>r.amount==null).length,missingSales:sales.filter(r=>r.amount==null).length,
    linked:linked.length,withSales:projects.filter(p=>p.sales.length>0).length,
    expected:sumAmounts(inventory),linkedExpected:sumAmounts(linked.flatMap(p=>p.inventory?[p.inventory]:[]))
  };
}
export function projectSearch(p:Project,name:string,term:string){
  const q=norm(term);
  return !q||[name,p.code,p.client,p.name,...p.orders.map(o=>o.ref),...p.sales.map(s=>s.ref)].some(v=>norm(v).includes(q));
}
export function accuracy(p:Project){
  const stage=p.inventory?.stage;
  return stage?(/^\d+(?:\.\d+)?$/.test(stage)?stage+"%":stage):"—";
}
