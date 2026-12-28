import Link from "next/link";
import {CheckCircle2,XCircle,AlertTriangle,HelpCircle,Link2} from "lucide-react";
import type {Project} from "@/lib/cxms/projects";
import {norm,type Item} from "@/lib/cxms/model";
import {formatAmount as fmt} from "@/lib/cxms/amounts";

// 표시 전용: 법인 접두사는 빼고 보여준다(원본 데이터는 그대로).
export const cleanPartnerName=(name:string)=>name.replace(/^\s*(?:주식회사|\(주\)|㈜)\s*/,"").replace(/\s*(?:주식회사|\(주\)|㈜)\s*$/,"").trim()||name;

type Tone="ok"|"bad"|"warn"|"info"|"muted";
const tones:Record<Tone,string>={
 ok:"border-emerald-600 bg-emerald-600 text-white",
 bad:"border-red-600 bg-red-50 text-red-800",
 warn:"border-amber-500 bg-amber-50 text-amber-900",
 info:"border-blue-600 bg-blue-600 text-white",
 muted:"border-slate-300 bg-slate-100 text-slate-600",
};
export function LinkBadge({tone,label}:{tone:Tone;label:string}){
 const Icon=tone==="ok"||tone==="info"?CheckCircle2:tone==="bad"?XCircle:tone==="warn"?AlertTriangle:HelpCircle;
 return <span className={"inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-sm font-extrabold leading-5 "+tones[tone]}>
  <Icon size={16} strokeWidth={2.6}/>{label}</span>;
}

// 인벤토리 상태: 계약업체로 연결 / 파트너명 누락이나 확정 수주로 식별(허용) / 미연결
export function inventoryState(p:Project):{tone:Tone;label:string}{
 if(p.inventory)return {tone:"ok",label:"인벤토리 연결됨"};
 const byOrder=p.orders.length>0||p.sales.some(s=>s.basis==="연결 수주");
 if(byOrder)return {tone:"warn",label:"인벤토리 파트너명 누락 · 확정 수주로 식별"};
 return {tone:"bad",label:"인벤토리 미연결"};
}
export function vrbState(p:Project):{tone:Tone;label:string}{
 if(p.vrb===undefined)return {tone:"muted",label:"VRB 미확인"};
 if(!p.vrb)return {tone:"bad",label:"VRB 미연동"};
 if(p.vrbLinks?.some(v=>v.approved))return {tone:"info",label:"VRB 승인 연결"};
 return {tone:"ok",label:"VRB 연동됨"};
}

// 파트너 확정 여부: 매출품의 매출처에 파트너가 직접 적혀 있으면 확정.
// 인벤토리 계약업체·연결 수주로만 붙은 건은 파트너와 실제로 했는지 확인필요.
const alias=(s:string)=>{let k=norm(s);if(k.startsWith("효성"))k="효성인포메이션시스템";if(k==="정원앤시스")k="정원엔시스";if(k==="엔티에스")k="앤티에스";return k};
export const saleConfirmed=(s:Item,partner:string)=>
 s.basis==="매출처"||s.basis==="확정 수주 계약업체"||(s.basis??"").startsWith("직접 확인")||(!!partner&&!!s.buyer&&alias(s.buyer)===alias(partner));
export function partnerState(p:Project,partner:string,sale?:Item):{tone:Tone;label:string}{
 const sales=sale?[sale]:p.sales;
 if(!sales.length)return {tone:"muted",label:"매출 없음 · 파트너 미확정"};
 const need=sales.filter(s=>!saleConfirmed(s,partner)).length;
 if(!need)return {tone:"ok",label:sales.some(s=>s.basis==="확정 수주 계약업체")?"파트너 확정 · 결재완료 수주 근거":"파트너 확정 · 매출/직접 확인"};
 return {tone:"warn",label:"파트너 귀속 확인 필요"+(sales.length>1?" "+need+"건":"")};
}
// 조달 확정 신호는 세금계산서 발행 경로가 나라장터인 경우뿐이다. 나머지는 미확인이라 표시하지 않는다.
export const isG2b=(p:Project,sale?:Item)=>(sale?[sale]:p.sales).some(s=>(s.detail?.invoiceType??"").includes("나라장터"));

// 행 맨 먼저 보이는 연동 여부 배지 묶음. 접힌 상태에서도 항상 보인다.
export function LinkageBadges({project:p,partner="",sale}:{project:Project;partner?:string;sale?:Item}){
 const inv=inventoryState(p),vrb=vrbState(p),ps=partnerState(p,partner,sale);
 return <span className="flex flex-wrap items-center gap-2">
  <LinkBadge tone={ps.tone} label={ps.label}/>
  {isG2b(p,sale)&&<LinkBadge tone="info" label="조달 · 나라장터 발행"/>}
  <LinkBadge tone={inv.tone} label={inv.label}/>
  <LinkBadge tone={vrb.tone} label={vrb.label}/>
  {p.orders.length>0
   ?<LinkBadge tone="ok" label={"확정 수주 연결됨 "+p.orders.length+"건"}/>
   :<LinkBadge tone="warn" label="확정 수주 없음"/>}
 </span>;
}

function Field({label,value}:{label:string;value?:string}){
 if(!value)return null;
 return <div className="min-w-0"><dt className="text-sm font-semibold text-slate-500">{label}</dt>
 <dd className="break-words text-base font-bold leading-7 text-slate-950">{value}</dd></div>;
}

// 토글로 펼쳤을 때 인벤토리와 VRB를 나란히 보여주는 상세 패널.
export function LinkageDetail({project:p,partner,admin}:{project:Project;partner:string;admin?:boolean}){
 const inv=p.inventory,links=p.vrbLinks??[];
 const orderRep=[...new Set(p.orders.map(o=>o.detail?.salesperson).filter(Boolean))].join(", ");
 const invOwner=[inv?.detail?.team,inv?.detail?.owner].filter(Boolean).join(" · ");
 return <div className="grid gap-3 lg:grid-cols-2" aria-label="인벤토리·VRB 연동 상세">
  <section className={"rounded-2xl border-2 p-4 "+(inv?"border-emerald-200 bg-emerald-50/60":"border-amber-300 bg-amber-50/70")}>
   <h3 className="mb-3 flex flex-wrap items-center gap-2 text-lg font-extrabold"><Link2 size={19}/>인벤토리
    <LinkBadge {...inventoryState(p)}/></h3>
   {inv?<dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
     <Field label="프로젝트 코드" value={p.code}/>
     <Field label="계약업체 · 파트너" value={cleanPartnerName(partner)}/>
     <Field label="파트너 확정 여부" value={partnerState(p,partner).label}/>
     <Field label="사업명" value={inv.name||p.name}/>
     <Field label="고객사" value={inv.client||p.client}/>
     <Field label="예상 수주 시기" value={[inv.year,inv.date].filter(Boolean).join(" ")}/>
     <Field label="확도 · 상태" value={inv.stage}/>
     <Field label="등록 제품" value={inv.products?.join(", ")}/>
     <Field label="인벤토리 예상 제품액" value={inv.amount==null?"미입력":fmt(inv.amount)+"원"}/>
     <Field label="인벤토리 영업 담당" value={invOwner}/>
     <Field label="확정 수주 영업대표" value={orderRep}/>
    </dl>
   :<div className="space-y-2 text-base leading-7">
     <p className="font-bold">{p.orders.length>0
      ?"인벤토리 계약업체(파트너명)가 누락됐지만 확정 수주로 파트너를 식별해 집계 중입니다. 허용 상태입니다."
      :"연결된 인벤토리 사업이 없습니다. 확정 수주도 없어 파트너 식별 근거를 확인해야 합니다."}</p>
     <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
      <Field label="프로젝트 코드" value={p.code}/>
      <Field label="식별된 파트너" value={cleanPartnerName(partner)}/>
      <Field label="사업명" value={p.name}/>
      <Field label="고객사" value={p.client}/>
      <Field label="확정 수주" value={p.orders.length?p.orders.map(o=>o.order).filter(Boolean).join(", "):"없음"}/>
      <Field label="확정 수주 영업대표" value={orderRep||"미확인"}/>
     </dl>
    </div>}
  </section>
  <section className={"rounded-2xl border-2 p-4 "+(links.length?"border-blue-200 bg-blue-50/60":p.vrb===""?"border-red-300 bg-red-50/70":"border-slate-200 bg-slate-50")}>
   <h3 className="mb-3 flex flex-wrap items-center gap-2 text-lg font-extrabold"><Link2 size={19}/>VRB
    <LinkBadge {...vrbState(p)}/></h3>
   {links.length?links.map(v=><dl key={v.no} className="grid gap-x-4 gap-y-2 border-b border-blue-100 pb-3 last:border-0 last:pb-0 sm:grid-cols-2">
     <Field label="VRB 번호" value={v.no+(v.approved?" · 승인 연결":"")}/>
     <Field label="VRB 프로젝트 코드" value={v.code}/>
     <Field label="VRB 사업명" value={v.name}/>
     <Field label="고객사" value={v.client}/>
     <Field label="사업 진행 상태" value={v.biz}/>
     <Field label="비용 진행 상태" value={v.cost}/>
     <Field label="구분" value={v.type}/>
     <Field label="영업대표" value={orderRep||"수주 기록에서 미확인"}/>
    </dl>)
   :<div className="space-y-2 text-base leading-7">
     <p className="font-bold">{p.vrb===""
      ?"VRB와 연동되지 않았습니다. 같은 사업의 VRB가 있는지 후보 검토에서 확인하세요."
      :"VRB 연동 여부를 아직 확인하지 못했습니다. 관리자 계정에서 VRB 데이터를 갱신하면 표시됩니다."}</p>
     {admin&&<Link className="inline-block rounded-lg bg-blue-700 px-4 py-2 text-base font-bold text-white hover:bg-blue-800" href="/dashboard/revenue/vrb">VRB 연동 · 후보 검토 열기</Link>}
    </div>}
  </section>
 </div>;
}
