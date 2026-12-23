import {useEffect,useRef,useState} from "react";
import {ChevronDown,ChevronRight,ArrowUpRight} from "lucide-react";
import Link from "next/link";
import type {Item} from "@/lib/cxms/model";
import {hasBreakdown,type Project} from "@/lib/cxms/projects";
import {formatAmount as format} from "@/lib/cxms/amounts";
import {missing,salesRef,type Mode} from "@/lib/cxms/sales-data";
import {ProjectRecord} from "./project-record";
import {LinkageBadges,cleanPartnerName} from "./linkage";

type Props={project:Project;sale:Item;value:number|null;mode:Mode;partner:string;
  version:string;admin:boolean;partnerId:string;expanded:boolean;targeted:boolean};
const money=(v?:number|null)=>v==null?"미입력":format(v)+"원";

export function SaleDetail({project:p,sale:s,value,mode,partner,version,admin,partnerId,expanded,targeted}:Props){
 const [visible,toggle]=useState(expanded);
 const node=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(targeted)node.current?.scrollIntoView({block:"center"})},[targeted]);
 const linked=s.order?p.orders.find(o=>o.order===s.order):undefined;
 const reason=missing(p,s);
 const basis=s.basis||(p.inventory?"인벤토리 계약업체":"");
 const amounts:[string,number|null|undefined][]=[["제품",s.product]];
 if(hasBreakdown(s))amounts.push(["상품",s.goods],["용역",s.service],["유지보수",s.maintenance]);
 return <div ref={node} className={"overflow-hidden rounded-xl border bg-white "+(visible?"border-blue-200":"border-slate-200")}>
   <button type="button" onClick={()=>toggle(!visible)} aria-expanded={visible}
     className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 px-4 py-4 text-left text-base hover:bg-blue-50">
     {visible?<ChevronDown size={20}/>:<ChevronRight size={20}/>}
     <LinkageBadges project={p} partner={partner} sale={s}/>
     <b className="text-lg">{s.date||"일자 미확인"}</b>
     <span className="break-all text-slate-700">{salesRef(s)}</span>
     <span className="rounded bg-emerald-50 px-2.5 py-1 text-sm font-bold text-emerald-800">{s.stage}</span>
     {p.vrb&&<span className="text-sm font-bold text-blue-800">VRB {p.vrb}</span>}{reason&&<span className="text-sm font-bold text-amber-800">{reason}</span>}
     <span className="ml-auto text-slate-600">{mode} <b className="ml-2 text-lg tabular-nums text-slate-950">{money(value)}</b></span>
   </button>
   {visible&&<div className="space-y-3 border-t px-4 py-4 text-base leading-7">
     <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
       {[[basis?"파트너 · "+basis:"집계 파트너",cleanPartnerName(partner)],["매출처",s.buyer||"미확인"],["고객사",p.client||"미확인"],
         ["매출 전액",money(s.amount)]].map(([k,v])=><div key={k}><dt className="mb-1 text-sm font-semibold text-slate-500">{k}</dt><dd className="break-words font-bold">{v}</dd></div>)}
     </dl><Link href={"/dashboard/partners/"+partnerId} className="inline-flex items-center gap-1 font-semibold text-blue-700">{cleanPartnerName(partner)} 파트너 상세로 이동<ArrowUpRight size={14}/></Link>
     <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 tabular-nums">
      {amounts.filter(([,v])=>v!=null).map(([k,v])=><span key={k} className="text-slate-600">{k} <b className="ml-1 text-slate-900">{money(v)}</b></span>)}
      {!hasBreakdown(s)&&<span className="text-sm leading-6 text-slate-500">상품·용역·유지보수 내역 미수집</span>}
     </div>
     {admin&&!linked?.hasRecord&&!s.hasRecord&&<p className="text-sm text-slate-600">매출 품의 상신자　<span className="font-semibold">미확인</span></p>}
     {admin&&<ProjectRecord project={p} version={version} sale={s}/>}
     {linked?<details className="border-t pt-3">
       <summary className="cursor-pointer font-semibold text-blue-800">연결 수주 보기　{linked.order}</summary>
       <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-slate-700">
         <span>수주일　{linked.date||"미입력"}</span><span>수주 계약 전체 금액　{money(linked.amount)}</span>
       </div>
     </details>:s.order?<p className="text-sm text-slate-500">매출에 기재된 수주 코드　{s.order}</p>:null}
   </div>}
 </div>;
}
