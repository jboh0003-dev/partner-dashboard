import Link from "next/link";
import {useState} from "react";
import {ChevronLeft,Download,Search} from "lucide-react";
import {norm,type Snapshot,type ReviewSale} from "@/lib/cxms/model";
import type {Project} from "@/lib/cxms/projects";
import {formatAmount as fmt} from "@/lib/cxms/amounts";
import {salesRef} from "@/lib/cxms/sales-data";
import {Period} from "./period";
import {Setup} from "./pc-sync";

const field="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold";
export function csv(rows:(string|number|null|undefined)[][],filename:string){
 const body=rows.map(row=>row.map(v=>{const t=String(v??"");return '"'+(typeof v==="string"&&/^\s*[=+@-]/.test(t)?"'":"")+t.replace(/"/g,'""')+'"'}).join(",")).join("\r\n");
 const link=document.createElement("a");
 link.href=URL.createObjectURL(new Blob(["\ufeff",body],{type:"text/csv;charset=utf-8"}));
 link.download=filename+".csv";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
}

type Entry=ReviewSale & {partner:string;href?:string};
export function Ledger({snapshot,projects,names,period,reviewOnly=false,close}:{reviewOnly?:boolean;snapshot:Snapshot;projects:Project[];names:Map<string,string>;period:string;close:()=>void}){
 const {review,checks}=snapshot.report;
 const audit=checks[1];
 const [year,change]=useState(period),[scope,setScope]=useState(reviewOnly?"파트너 집계 외":"전체"),[search,query]=useState(""),[limit,more]=useState(50);
 const entries:Entry[]=projects.flatMap(p=>p.sales.map(s=>({
    href:"/dashboard/revenue?"+new URLSearchParams({business:"all",partner:p.id,project:p.code,month:s.date.slice(0,7),sale:s.ref}),
    date:s.date,year:s.year,code:p.code,name:p.name,buyer:s.buyer||"",ref:salesRef(s),
    reason:"",amount:s.amount,product:s.product??null,maintenance:s.maintenance??null,hasInventory:!!p.inventory,
    hasOrder:!!s.order&&p.orders.some(o=>o.order===s.order),partner:names.get(p.id)||"기존 파트너"
 })));
 for(const r of review??[])entries.push({...r,partner:""});
 const years=[...new Set(entries.map(e=>e.year))];
 const q=norm(search);
 const base=entries.filter(e=>(year==="전체"||year===e.year)&&(!q||[e.code,e.name,e.buyer,e.ref,e.partner,e.reason].some(x=>norm(x).includes(q))));
 const filters:Record<string,(e:Entry)=>boolean>={
   "전체":()=>true,"미연결":e=>!e.hasInventory||!e.hasOrder,"수주 미연결":e=>!e.hasOrder,"인벤토리 미연결":e=>!e.hasInventory,
   "파트너 집계 외":e=>!!e.reason
 };
 const shown=base.filter(filters[scope]).sort((a,b)=>b.date.localeCompare(a.date));
 const status=(e:Entry)=>[e.hasOrder?"":"수주",e.hasInventory?"":"인벤토리"].filter(Boolean).join("·");
 function download(){
  csv([["매출일","매출코드 / 회차","사업명","코드","매출처","파트너","미연결 항목","집계 구분","매출액(원)","제품(원)","유지보수(원)"],
   ...shown.map(e=>[e.date,e.ref,e.name,e.code,e.buyer,e.partner,status(e),e.reason||"파트너 집계",e.amount,e.product,e.maintenance])],"CXMS_결재완료_원장_"+year);
 }
 return <main className="space-y-4 pb-12 text-slate-950">
   <div className="flex flex-wrap items-center justify-between gap-2">
     <button className="flex items-center gap-2 text-xl font-bold" onClick={close}><ChevronLeft size={21}/> 매출 원장</button>
     <Period years={years} value={year} change={v=>{change(v);more(50)}}/>
   </div>
   <section className="rounded-2xl bg-slate-950 p-5 text-white">
     <p className="text-sm text-slate-300">CXMS 결재완료 원본 · 모든 기간 · 필터 적용 전</p>
     <div className="mt-1 flex flex-wrap items-baseline gap-x-6 gap-y-1">
      <strong className="text-2xl">{fmt(audit.count)}건　{audit.original==null?"금액 일부 미입력":fmt(audit.original)+"원"}</strong>
      <span>파트너 집계 {fmt(audit.included)}건</span><span>집계 외 {fmt(audit.excluded)}건　{audit.outside==null?"":fmt(audit.outside)+"원"}</span>
     </div>
   </section>
   {!review&&audit.excluded>0&&<div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
    <b>파트너 집계 외 {fmt(audit.excluded)}건은 현재 합계만 볼 수 있습니다.</b>
    <p>기존 수집본은 해당 행을 보관하지 않았습니다. v3로 다시 갱신하면 승인한 관리자에게 상세 내역이 표시됩니다. 아래 목록과 CSV는 열람 가능한 행만 포함합니다.</p>
   </div>}
   <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
    <div className="flex flex-wrap items-center justify-between gap-2 p-4">
      <label className={field+" flex min-w-0 flex-1 items-center gap-2"}><Search size={16}/><input aria-label="원장 검색" className="min-w-0 flex-1 bg-transparent outline-none" type="search" placeholder="매출처, 파트너, 사업명, 코드, 제외 사유" value={search} onChange={e=>{query(e.target.value);more(50)}}/></label>
      <button className={field+" flex items-center gap-2"} onClick={download} disabled={!shown.length}><Download size={16}/>원장 CSV</button>
    </div>
    <div className="flex flex-wrap gap-1 px-4 pb-3">{Object.entries(filters).map(([name,test])=>
      <button className={"rounded-lg px-3 py-2 text-sm font-semibold "+(scope===name?"bg-slate-950 text-white":"bg-slate-100 text-slate-700")} aria-pressed={scope===name} key={name} onClick={()=>{setScope(name);more(50)}}>{name} {name==="파트너 집계 외"&&!review&&audit.excluded?"상세 미수집":fmt(base.filter(test).length)}</button>)}</div>
    <div className="max-h-[60vh] overflow-auto">
      <table className="w-full min-w-[920px] text-left text-sm"><thead className="sticky top-0 bg-slate-100 text-slate-600"><tr>
        {["매출일 / 회차","사업명 / 코드","매출처","파트너","미연결 항목","집계 구분","매출액 (원)"].map(h=><th className="p-3 last:text-right" key={h}>{h}</th>)}
      </tr></thead><tbody>{shown.slice(0,limit).map((e,i)=><tr key={i} className="border-t border-slate-100 hover:bg-blue-50">
        <td className="whitespace-nowrap p-3">{e.date||"—"}{e.href?<Link prefetch={false} href={e.href} className="block text-xs font-semibold text-blue-700 hover:underline">{e.ref} · 상세 보기</Link>:<small className="block text-slate-500">{e.ref||"—"}</small>}</td>
        <td className="max-w-xs p-3 font-semibold">{e.name||"사업명 미확인"}<small className="block font-normal text-slate-500">{e.code||"코드 없음"}</small></td>
        <td className="p-3">{e.buyer||"—"}</td><td className="p-3">{e.partner||"—"}</td>
        <td className="p-3 text-amber-800">{status(e)||"—"}</td><td className="p-3">{e.reason||"파트너 집계"}</td>
        <td className="p-3 text-right font-bold tabular-nums">{fmt(e.amount)}</td>
      </tr>)}</tbody></table>
      {!shown.length&&<p className="p-6 text-center text-sm">현재 조건에서 열람할 수 있는 매출이 없습니다.</p>}
      {shown.length>limit&&<button className="w-full border-t p-4 text-sm font-semibold" onClick={()=>more(limit+100)}>더 보기　{limit} / {shown.length}</button>}
    </div>
    <p className="border-t p-4 text-xs leading-5 text-slate-600">중복·업체 불일치·파트너 미확인 등은 파트너 실적 합계에 포함하지 않습니다. 미연결 항목은 해당 거래에 연결된 자료를 기준으로 표시합니다.</p>
   </section>
   <button className={field} onClick={close}>매출분석으로 돌아가기</button>
   <Setup/>
 </main>;
}
