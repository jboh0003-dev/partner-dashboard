"use client";
import {useState,useMemo} from "react";
import Link from "next/link";
import {Search} from "lucide-react";
import {type Item,type Partner,norm,type Snapshot,compareDeals} from "./model";

import {ImportButton} from "./import-button";
import {Comparison} from "./comparison";
const box="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const btn="rounded-lg border px-3 py-2 text-sm font-semibold transition hover:border-slate-500";
const types=["영업기회","수주","매출"];
const fmt=(n:number)=>n.toLocaleString("ko-KR",{maximumFractionDigits:3});
function total(a:Item[]){
 return a.length&&a.every(r=>r.amount!==null)?a.reduce((t,r)=>t+(r.amount??0),0):null
}
const stamp=(time:string)=>new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(time));

type Props={admin:boolean;directory:Partner[];snapshot:Snapshot|null;selected:string};
export default function Revenue({admin,directory,snapshot,selected}:Props){
 if(!snapshot)return <main className="space-y-5 pb-12">
   <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#151619] px-6 py-7 text-white">
     <div><h1 className="text-2xl font-bold">파트너 매출분석</h1>
     <p className="mt-2 text-sm text-slate-300">영업기회 · 수주 · 결재완료 매출</p></div>
     {admin&&<ImportButton snapshot={null}/>}
   </section>
   <section className={box}>
    <h2 className="mb-3 text-lg font-bold">아직 저장된 CXMS 실적이 없습니다.</h2>
    {admin?<><p className="leading-7">상단 <b>CXMS 저장</b>을 누른 뒤 파일 이름 칸에 아래 경로를 붙여넣고 <b>열기</b>를 누르세요.</p>
    <code className="my-4 block break-all rounded-lg bg-slate-100 p-4 text-sm select-all">%USERPROFILE%\CXMS\CXMS_Local.json</code>
    <p className="text-sm text-slate-600">선택 즉시 파트너 실적을 검증하고 사내 계정이 함께 보는 DB에 저장합니다. 저장 후에는 파일 없이 조회할 수 있습니다.</p></>:<p>관리자가 실적을 등록하면 여기에 표시됩니다.</p>}
   </section>
 </main>;
 return <SavedRevenue directory={directory} admin={admin} snapshot={snapshot} selected={selected}/>;
}

function SavedRevenue({admin,directory,snapshot,selected}:Props & {snapshot:Snapshot}){
 const report=snapshot.report;
 const [focus,setFocus]=useState("");
 const [partner,pick]=useState(selected),[term,query]=useState(""),[fy,year]=useState("전체"),[type,choose]=useState("매출"),[product,setProduct]=useState("전체"),[expand,more]=useState(false);
 const rows=report.rows;
 const current=directory.find(p=>p.id===partner);
 const years=Array.from(new Set(rows.map(r=>r.year))).sort().reverse();
 const byId=useMemo(()=>new Map(directory.map(p=>[p.id,p.name])),[directory]);
 const deals=useMemo(()=>compareDeals(rows,byId,partner,fy,term),[rows,byId,partner,fy,term]);
 const linked=deals.flatMap(d=>[...d.orders,...d.sales]);
 const valid=linked.concat(rows.filter(r=>r.type==="영업기회").filter(r=>byId.has(r.id)&&(!partner||partner===r.id)&&(fy==="전체"||r.year===fy)&&[r.client,r.name,r.code,byId.get(r.id)||""].some(x=>norm(x).includes(norm(term)))));
 const base=valid.filter(r=>r.type===type);
 const items=base.map(r=>({...r,amount:product==="CONTRABASS"?r.cb:product==="VIOLA"?r.viola:product==="CMP"?r.cmp:r.amount})).filter(r=>product==="전체"||r.amount!==0).sort((a,b)=>(b.amount??0)-(a.amount??0));
 function group(key:(i:Item)=>string){
  const m=new Map<string,Item[]>();
  for(const r of items){const k=key(r);const a=m.get(k)||[];a.push(r);m.set(k,a)}
  return Array.from(m,([id,a])=>({id,count:a.length,value:total(a)})).sort((a,b)=>(b.value??-Infinity)-(a.value??-Infinity))
 }
 const ranked=group(r=>partner?r.client||"미입력":r.id);
 const timeline=group(r=>type==="영업기회"?r.year+" "+(r.date||"분기 미정"):r.date.slice(0,7)||"미정").sort((a,b)=>a.id.localeCompare(b.id,"ko",{numeric:true}));
 const unit="CXMS 원본 단위";
 const money=(n:number|null)=>n===null?"—":fmt(n);
 function reset(){setFocus("");year("전체");query("");setProduct("전체");more(false)}
 function select(id:string){setFocus("");pick(id);query("");more(false)}
 function change(t:string){setFocus("");choose(t);setProduct("전체");more(false)}
 function tabs(options:string[],value:string,update:(v:string)=>void){
 return <div className="flex flex-wrap gap-1">{options.map(o=><button key={o} aria-pressed={value===o} className={btn+(o===value?" border-black bg-black text-white":" border-slate-200 bg-white text-slate-600")} onClick={()=>update(o)}>{o}</button>)}</div>
 }
 function bars(a:typeof ranked,time=false){
 const max=Math.max(1,...a.map(x=>Math.abs(x.value||0)));
 return <div className="mt-3 max-h-80 overflow-auto">{a.length===0?<p className="py-8 text-center text-sm text-slate-500">해당 조건에 표시할 내역이 없습니다.</p>:a.map((g,i)=>{
 const name=time||partner?g.id:byId.get(g.id);
 return <button key={g.id} disabled={time||!!partner} onClick={()=>select(g.id)} className="flex w-full items-center gap-3 border-b border-slate-100 py-3 text-left text-sm last:border-0 enabled:hover:bg-slate-50">
 {!time&&<span className="w-5 text-center text-slate-500">{i+1}</span>}
 <span className="w-2/5 truncate font-semibold" title={name}>{name}</span>
 <span className="h-2 flex-1 overflow-hidden rounded bg-slate-100"><span className="block h-full rounded bg-slate-800" style={{width:Math.abs(g.value||0)/max*100+"%"}}/></span>
 <span className="text-xs text-slate-500">{g.count}건</span><strong className="min-w-16 text-right">{money(g.value)}</strong></button>})}</div>
 }
 function download(){
 const data=[["파트너","유형","프로젝트코드","사업명","고객사","기준연도","분기 또는 일자","상태","코드","금액("+unit+")", "제품"],...items.map(r=>[byId.get(r.id),r.type,r.code,r.name,r.client,r.year,r.date,r.stage,r.ref,r.amount,product])];
 const csv=data.map(row=>row.map(v=>{const s=String(v??"");return '"'+(typeof v==="string"&&/^\s*[=+@-]/.test(s)?"'":"")+s.replace(/"/g,'""')+'"'}).join(",")).join("\r\n");
 const link=document.createElement("a");link.href=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));link.download="Partner_Connect_"+type+".csv";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
 }
 return <main className="space-y-5 pb-12 text-slate-950">
 <section className="relative overflow-hidden rounded-2xl bg-[#151619] px-6 py-7 text-white">
 <svg aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 h-full w-1/2 opacity-30" viewBox="0 0 600 220" preserveAspectRatio="none">{Array.from({length:42},(_,i)=><path key={i} d={`M0 ${230+i*3} C240 ${210-i*5} 270 ${-130+i*9} 430 ${65+i*4} S630 ${200-i*7} 730 -10`} stroke="white" fill="none"/>)}</svg>
 <div className="relative flex flex-wrap items-center justify-between gap-4"><h1 className="text-2xl font-bold tracking-tight">{current?current.name+" · 사업 이력":"파트너 매출분석"}</h1>
 <div className="flex flex-wrap gap-2">{current&&<Link href={"/dashboard/partners/"+current.id} className={btn+" border-white/40"}>파트너 상세</Link>}
 {admin&&<ImportButton snapshot={snapshot}/>}</div></div>
 <div className="relative mt-5 flex max-w-3xl flex-wrap gap-2">
 <select aria-label="파트너 선택" className="max-w-full rounded-xl bg-white px-3 py-3 text-sm text-black sm:w-56" value={partner} onChange={e=>select(e.target.value)}><option value="">전체 파트너</option>{directory.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
 <label className="flex min-w-48 flex-1 items-center gap-2 rounded-xl bg-white px-4 text-slate-500"><Search size={18}/><input className="min-w-0 flex-1 bg-transparent py-3 text-sm text-black outline-none" type="search" placeholder="파트너명, 고객사, 사업명, 프로젝트코드" value={term} onChange={e=>query(e.target.value)}/></label></div>
 <div className="relative mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-200">
   <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold"><span className="h-2 w-2 rounded-full bg-emerald-300"/>DB 저장 완료</span>
   <span>수집 {stamp(report.time)}</span><span>저장 {stamp(snapshot.savedAt)}</span><span>{unit}</span>
 </div>
 {admin&&<p className="relative mt-3 text-xs text-slate-300">원본 인벤토리 {fmt(report.inventory)}건 · 수주 {fmt(report.orders)}건 · 매출 {fmt(report.sales)}건　|　CXMS 갱신에서 새 파일을 선택하면 저장된 자료를 교체합니다.</p>}
 </section>
 {admin&&<details className="rounded-xl border bg-white px-4 py-3 text-sm">
 <summary className="cursor-pointer font-semibold">전체 자료 검증 · {report.checks.some(c=>c.missing)?"금액 누락 확인 필요":"집계액과 제외액의 합이 원본과 일치"} · 수주 {report.checks[0].excluded}건 / 결재완료 매출 {report.checks[1].excluded}건 제외</summary>
 <p className="my-3 text-xs text-slate-600">필터 적용 전 기준입니다. 매출 {report.sales}건 중 결재 전 {report.sales-report.checks[1].count}건은 대조 대상에서 뺐습니다. 업체 미일치, 중복, 연결 불가 등으로 제외한 내역은 별도 표시합니다.</p>
 <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-right tabular-nums"><thead className="bg-slate-50"><tr>{["구분","원본 건수","원본 금액","집계 건수","집계 금액","제외 건수","제외 금액","금액 누락"].map(h=><th key={h} className="p-2 first:text-left">{h}</th>)}</tr></thead>
 <tbody>{report.checks.map(c=><tr key={c.type}><td className="p-2 text-left">{c.type}</td>{[c.count,c.original,c.included,c.inside,c.excluded,c.outside,c.missing].map((x,i)=><td className="p-2" key={i}>{money(x)}</td>)}</tr>)}</tbody></table></div>
 </details>}
 <div className="flex flex-wrap items-center justify-between gap-3">{tabs(["전체",...years],fy,year)}<button className={btn} onClick={()=>{reset();pick("")}}>필터 초기화</button></div>
 <div className="grid gap-3 sm:grid-cols-3">{types.map(t=>{const a=valid.filter(r=>r.type===t);return <button key={t} onClick={()=>change(t)} aria-pressed={type===t} className={box+" text-left "+(type===t?"ring-2 ring-black":"hover:border-slate-400")}>
 <div className="flex justify-between text-sm text-slate-600"><span>{t==="영업기회"?"예상 제품금액":t==="수주"?"수주액":"매출액 · 결재완료"}</span>{a.length>0&&<span>{a.length}건</span>}</div>
 <div className="mt-3 text-2xl font-bold tabular-nums">{a.length?money(total(a)):"해당 내역 없음"}</div></button>})}</div>
 <Comparison deals={deals} names={byId} select={select} year={fy}/>
 <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">{type} 분석</h2>{type==="영업기회"&&tabs(["전체","CONTRABASS","VIOLA","CMP"],product,setProduct)}</div>
 <div className="grid gap-4 xl:grid-cols-2"><section className={box}><h3 className="font-bold">{partner?"고객사":"파트너"}별 금액 순위 · {ranked.length}곳</h3>{bars(ranked)}</section>
 <section className={box}><h3 className="font-bold">{type==="영업기회"?"예상 수주 분기별 금액":"월별 "+type+"금액"}</h3>{bars(timeline,true)}</section></div>
 <section className={box}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{product==="전체"?"":product+" "}{type} 이력 · {items.length}건</h3><button className={btn} disabled={!items.length} onClick={download}>CSV 저장</button></div>
 {focus&&<div className="mt-4 rounded-xl bg-slate-100 p-4 text-sm">
 <div className="flex items-center justify-between"><strong>사업 이력 · {focus}</strong><button className={btn} onClick={()=>setFocus("")}>닫기</button></div>
 <p className="my-2 text-xs">동일 프로젝트코드로 연결된 전체 기간 내역 · 단계별 업체가 다를 수 있습니다.</p>
 {rows.filter(x=>x.code===focus&&(!partner||x.id===partner)).map((x,i)=><div key={i} className="flex flex-wrap justify-between gap-2 border-t border-slate-200 py-2"><b>{x.type} · {byId.get(x.id)}</b><span>{x.ref}</span><span>{x.date||x.year} · {x.stage}</span><strong>{money(x.amount)} {unit}</strong></div>)}</div>}
 <div className="mt-4 overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr>{["파트너","사업명 / 코드","고객사","시기","확도·상태",type==="영업기회"?"제품금액":type+"액"].map(h=><th key={h} className="p-3 last:text-right">{h}</th>)}</tr></thead>
 <tbody>{items.slice(0,expand?undefined:15).map((r,i)=><tr className="border-b border-slate-100" key={i}><td className="p-3"><button className="font-semibold hover:underline" onClick={()=>select(r.id)}>{byId.get(r.id)}</button></td><td className="max-w-sm whitespace-normal p-3"><button className="text-left font-medium underline underline-offset-4" onClick={e=>{setFocus(r.code);e.currentTarget.closest("section")?.scrollIntoView({block:"start"})}}>{r.name||r.code}</button><div className="text-xs text-slate-500">{r.code} {r.ref!==r.code?r.ref:""}</div></td><td className="p-3">{r.client}</td><td className="p-3">{r.type!=="영업기회"||r.date.includes("-")?r.date:r.year+" "+r.date}</td><td className="p-3">{r.stage}</td><td className="p-3 text-right font-semibold">{money(r.amount)}</td></tr>)}</tbody></table></div>
 {items.length>15&&<button className={btn+" mt-3"} onClick={()=>more(!expand)}>{expand?"접기":"전체 보기"}</button>}</section>
 <div className="space-y-1 text-sm leading-6 text-slate-600">
 <p>수주 고객사를 우선 대조하고 미일치 시 인벤토리 계약업체, 단일 매출 파트너 순으로 대조합니다. 매출은 프로젝트·수주 코드가 동일한 결재완료 건을 합산합니다. 수주·매출은 총액 기준입니다. 효성으로 시작하는 명칭은 효성인포메이션시스템에 포함합니다.</p>{admin&&<p>전체 제외 행 · 연결 불가 {report.skipped.unmatched} · 파트너 상충 {report.skipped.conflict} · 식별코드 누락 또는 중복 {report.skipped.invalid} · 결재 전 {report.skipped.pending}</p>}
 <p>연도는 예상 수주연도, 수주일, 매출일을 각각 따릅니다. 제품 필터는 영업기회 분석에만 적용됩니다.</p></div></main>;
}
