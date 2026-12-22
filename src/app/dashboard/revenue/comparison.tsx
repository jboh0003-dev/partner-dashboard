import {ProjectRecord} from "./project-record";
import {useState} from "react";
import {ChevronDown,ChevronRight} from "lucide-react";
import {accuracy,hasBreakdown,summarize,type Project} from "@/lib/cxms/projects";
import {formatAmount as fmt,sumAmounts} from "@/lib/cxms/amounts";
import type {Item} from "@/lib/cxms/model";

const box="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const line="flex flex-wrap items-baseline justify-between gap-2";
const hint="text-xs leading-5 text-slate-500";
const cell="px-3 py-3 text-right tabular-nums";
const small="mt-1 block text-xs font-normal text-slate-500";
function moneyCell(items:Item[]){
  const missing=items.filter(i=>i.amount===null).length;
  return <>{fmt(sumAmounts(items))}{missing>0&&<small className="block text-amber-800">미입력 {missing}건</small>}</>;
}

export function KPIs({projects,attached}:{projects:Project[];attached:boolean}){
  const a=summarize(projects);
  const rate=a.inventory.length?(a.linked*100/a.inventory.length).toFixed(1)+"%":"—";
  const cards=[
    [attached?"등록 인벤토리":"사업 수",fmt(projects.length)+"건",attached?"예상 제품액 "+(a.expected==null?"해당 없음":fmt(a.expected)+"원"):"선택한 기준에 해당하는 사업"],
    [attached?"실수주 연결":"수주 사업",fmt(a.linked)+"건",(attached?"연결률 "+rate+" · ":"")+"수주 "+fmt(a.orders.length)+"건"],
    ["확인 수주액",a.missing&&a.booked==null?"금액 미입력":fmt(a.booked), "금액 확인 "+fmt(a.orders.length-a.missing)+"건 · 미입력 "+fmt(a.missing)+"건"],
    ["매출액 · 결재완료",fmt(a.realized),fmt(a.withSales)+"개 사업 · 매출 "+fmt(a.sales.length)+"건"+(a.missingSales?" · 미입력 "+a.missingSales+"건":"")]
  ];
  return <div className="space-y-3">
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(([label,value,detail],i)=><div className={box+(i===3?" border-slate-900 !bg-slate-900 text-white":"")} key={label}>
        <div className={"text-sm font-medium "+(i===3?"text-slate-300":"text-slate-600")}>{label}{i>=2&&" (원)"}</div>
        <div className="mt-2 break-words text-2xl font-bold tracking-tight tabular-nums">{value}</div>
        <div className={"mt-2 text-xs "+(i===3?"text-slate-300":i===2&&a.missing?"text-amber-800":"text-slate-500")}>{detail}</div>
      </div>)}
    </div>
    <p className="text-sm leading-6 text-slate-600">
      {attached&&<>수주 연결 사업의 인벤토리 예상 제품액 <strong>{a.linkedExpected!=null?fmt(a.linkedExpected)+"원":"해당 없음"}</strong> · </>}
      수주 건수에는 총액 미입력 건도 포함하며, 수주액은 입력된 금액만 합산합니다.
    </p>
  </div>;
}

function Detail({project:p,admin,version}:{project:Project;admin:boolean;version:string}){
  const inv=p.inventory;
  return <div className="space-y-3 bg-slate-50 px-5 py-4 text-left">
    <div className={line}>
      <strong>{p.client||"고객사 미입력"}</strong><span className={hint}>{p.category} · {p.reason}</span>
    </div>
    {admin&&<ProjectRecord project={p} version={version}/>}
    {inv&&<p className="text-sm">인벤토리 {inv.year} {inv.date} · 확도 {accuracy(p)} {inv.status?" · "+inv.status:""} · 예상 제품액 {fmt(inv.amount)}
      {hasBreakdown(inv)&&" · 예상 유지보수액 "+fmt(inv.maintenance)}
      {inv.businessType&&" · "+inv.businessType}</p>}
    {!p.orders.length&&!p.sales.length&&<p className={hint}>연결된 수주가 없습니다. 확도 100%인 사업도 수주 코드가 있어야 실수주로 집계됩니다.</p>}
    {p.sales.filter(s=>!p.orders.some(o=>o.order===s.order)).map(s=><div key={s.ref} className="flex justify-between py-2">
      <span>{s.date} · {s.ref} · 수주 미연결 또는 기간 외</span><b>매출 {fmt(s.amount)}</b>
    </div>)}
    {p.orders.map(order=>{
      const sales=p.sales.filter(s=>s.order===order.order);
      return <div key={order.order} className="overflow-hidden rounded-xl border bg-white">
        <div className="flex flex-wrap justify-between gap-3 bg-slate-100 p-3">
          <b>수주 {order.ref} · {order.date||"일자 미입력"}</b>
          <span>제품 {fmt(order.product)} {hasBreakdown(order)&&" · 유지보수 "+fmt(order.maintenance)}</span>
          <b>수주액 {order.amount==null?"미입력":fmt(order.amount)}</b>
          <b>매출액 {moneyCell(sales)}</b>
        </div>
        {!sales.length?<p className="p-3 text-xs">연결된 결재완료 매출이 없습니다.</p>:
          sales.map(s=><div key={s.ref} className="flex flex-wrap justify-between gap-2 border-t p-3 text-sm">
            <span>{s.date} · {s.ref}</span><span>제품 {fmt(s.product)} {hasBreakdown(s)&&" · 유지보수 "+fmt(s.maintenance)}</span>
            <b>매출 {fmt(s.amount)}</b>
          </div>)}
      </div>;
    })}
  </div>;
}

export function Comparison({admin,version,projects,names,select,partner}:{admin:boolean;version:string;projects:Project[];names:Map<string,string>;select:(s:string)=>void;partner:string}){
 const [open,toggle]=useState("");
 const [filter,setFilter]=useState("전체");
 const groups=new Map<string,Project[]>();
 for(const p of projects){
   const a=groups.get(p.id)??[];a.push(p);groups.set(p.id,a);
 }
 const summary=[...groups].map(([id,a])=>({id,...summarize(a)}))
   .sort((a,b)=>(b.realized??-Infinity)-(a.realized??-Infinity)||b.linked-a.linked);
 const filters=["전체",...(admin?["VRB 미연결"]:[]),"인벤토리 등록 · 수주 없음","수주 연결","수주 미연결","수주액 미입력","매출 발생"];
 const list=projects.filter(p=>filter==="VRB 미연결"?p.vrb==="":filter==="인벤토리 등록 · 수주 없음"?p.noOrder:filter==="수주 연결"?p.orders.length>0:filter==="수주 미연결"?!p.orders.length:
   filter==="수주액 미입력"?p.orders.some(o=>o.amount==null):filter==="매출 발생"?p.sales.length>0:true)
   .sort((a,b)=>(sumAmounts(b.sales)??-Infinity)-(sumAmounts(a.sales)??-Infinity)||b.orders.length-a.orders.length||
     (b.inventory?.amount??0)-(a.inventory?.amount??0));
 return <>
 {!partner&&summary.length>0&&<section className={box}>
  <div className={line}><h2 className="text-lg font-bold">파트너별 실적 · {summary.length}개사</h2><span className={hint}>파트너를 선택하면 해당 사업만 표시됩니다. 금액 단위는 원입니다.</span></div>
  <div className="mt-4 max-h-80 overflow-auto rounded-xl border">
   <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
    <thead className="sticky top-0 bg-slate-900 text-white"><tr>{["파트너","인벤토리","수주 사업","수주 건수","확인 수주액","매출 건수","매출액"].map(h=><th className="p-3 first:text-left" key={h}>{h}</th>)}</tr></thead>
    <tbody>{summary.map(g=><tr key={g.id} className="border-b hover:bg-slate-50">
     <td className="p-3 text-left"><button className="font-bold underline underline-offset-4" onClick={()=>select(g.id)}>{names.get(g.id)}</button></td>
     <td className={cell}>{g.inventory.length}</td><td className={cell}>{g.linked}</td><td className={cell}>{g.orders.length}</td>
     <td className={cell}>{moneyCell(g.orders)}</td><td className={cell}>{g.sales.length}</td><td className={cell+" font-bold"}>{moneyCell(g.sales)}</td></tr>)}</tbody>
   </table>
  </div>
 </section>}
 <section className={box}>
   <div className={line}>
    <h2 className="text-lg font-bold">사업별 이력 · {list.length}건</h2>
    <div className="flex flex-wrap gap-1">{filters.map(f=><button key={f} aria-pressed={filter===f} onClick={()=>{setFilter(f);toggle("")}}
      className={"rounded-lg px-3 py-2 text-xs font-semibold "+(filter===f?"bg-black text-white":"bg-slate-100 text-slate-600")}>{f}{f==="인벤토리 등록 · 수주 없음"?" "+projects.filter(p=>p.noOrder).length+"건":""}</button>)}</div>
   </div>
   <p className={"mt-2 "+hint}>사업명을 누르면 연결된 수주와 회차별 매출이 펼쳐집니다. 이 표의 상태 필터는 상단 합계에 영향을 주지 않습니다.</p>
   {!list.length?<p className="py-6 text-center">해당 사업이 없습니다.</p>:<div className="mt-3 max-h-[32rem] overflow-auto rounded-xl border text-sm tabular-nums">
    <div className="min-w-[890px]">
     <div className="sticky top-0 grid grid-cols-[2.6fr_.7fr_1.1fr_.7fr_1.15fr_1.15fr] bg-slate-100 p-3 text-right font-semibold">
       <span className="text-left">사업명 / 파트너</span><span>확도</span><span>예상 제품액</span><span>수주 건수</span><span>확인 수주액</span><span>매출액</span>
     </div>
     {list.map(p=>{
      const selected=open===p.key;
      return <div key={p.key} className="border-t">
        <button aria-expanded={selected} onClick={()=>toggle(selected?"":p.key)} className="grid w-full grid-cols-[2.6fr_.7fr_1.1fr_.7fr_1.15fr_1.15fr] items-center p-3 text-right hover:bg-slate-50">
         <span className="flex items-center gap-2 text-left font-semibold">
          {selected?<ChevronDown className="shrink-0" size={16}/>:<ChevronRight className="shrink-0" size={16}/>}
          <span className="break-words">{p.name||p.code}{p.noOrder&&<small className="ml-2 text-amber-800">수주 없음</small>}{p.vrb===""&&<small className="ml-2 text-amber-800">VRB 미연결</small>}<small className={small}>{p.category} · {names.get(p.id)} · {p.code}</small></span>
         </span>
         <span>{accuracy(p)}</span><span>{fmt(p.inventory?.amount)}</span><span>{p.orders.length||"0"}</span>
         <span>{moneyCell(p.orders)}</span><b>{moneyCell(p.sales)}</b>
        </button>
        {selected&&<Detail project={p} admin={admin} version={version}/>}
      </div>;
     })}
    </div>
   </div>}
 </section>
 </>;
}
