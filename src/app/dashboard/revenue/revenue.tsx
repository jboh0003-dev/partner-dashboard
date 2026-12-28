"use client";
import {useState,useMemo} from "react";
import Link from "next/link";
import {Search,RotateCcw,ChevronLeft,ChevronRight,ArrowUpRight} from "lucide-react";
import {type Item,type Partner,type Snapshot,isLegacyCxmsReport} from "@/lib/cxms/model";
import {formatAmount,sumAmounts} from "@/lib/cxms/amounts";

import {Period,thisYear} from "./period";
import {ExportButton} from "./export-button";
import {rowKey} from "@/lib/cxms/export-data";
import {saleWithinCutoff,isCountableSaleValue} from "@/lib/cxms/sales-policy";
import {Sales} from "./sales";
import {ProjectRecord} from "./project-record";
import {Setup} from "./pc-sync";
import {ImportButton} from "./import-button";
import {buildProjects,groups,hasBreakdown,projectSearch,summarize} from "@/lib/cxms/projects";
import {Comparison,KPIs} from "./comparison";
import {LinkageBadges,LinkageDetail,cleanPartnerName} from "./linkage";
const box="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const btn="rounded-lg border px-3.5 py-2.5 text-base font-semibold transition hover:border-slate-500";
const types=["영업기회","수주","매출"];
const fmt=(n:number)=>formatAmount(n);
const total=sumAmounts;
const stamp=(time:string)=>new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(time));

type Props={target?:{key:string;ref:string};period:string;setPeriod:(s:string)=>void;through?:string;month?:string;tracking?:boolean;initialCategory?:string;admin:boolean;directory:Partner[];snapshot:Snapshot|null;selected:string};
export default function Revenue({today,admin,directory,snapshot,selected,initialCategory,tracking,through,month,target}:Omit<Props,"period"|"setPeriod">&{today:string}){
 const [period,setPeriod]=useState(()=>month?.slice(0,4)||through?.slice(0,4)||thisYear());
 const [saleMonth,filterMonth]=useState(month||"");
 const [cutoff,limit]=useState(through||"");
 function changePeriod(v:string,future=false){
   filterMonth("");
   limit(!future&&v===today.slice(0,4)?today:"");
   setPeriod(v);
   const url=new URL(window.location.href);
   for(const key of ["through","month","project","sale","future"])url.searchParams.delete(key);
   if(future)url.searchParams.set("future","1");
   window.history.replaceState(null,"",url.pathname+url.search);
 }
 const [tracker,track]=useState(!!tracking);
 const [picked,pick]=useState(selected);
 function changeView(projects:boolean){
   track(projects);changePeriod(period);
   const url=new URL(window.location.href);
   if(projects)url.searchParams.set("view","projects");else url.searchParams.delete("view");
   if(picked)url.searchParams.set("partner",picked);else url.searchParams.delete("partner");
   url.searchParams.delete("business");
   window.history.replaceState(null,"",url.pathname+url.search);
 }
 if(!snapshot)return <main className="space-y-5 pb-12">
   <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#151619] px-6 py-4 text-white">
     <div><h1 className="text-2xl font-bold">파트너 매출분석</h1>
     <p className="mt-2 text-sm text-slate-300">CXMS 결재완료 매출</p></div>
     {admin&&<ImportButton snapshot={null}/>}
   </section>
   {admin?<Setup open/>:<section className={box}>관리자가 실적을 등록하면 여기에 표시됩니다.</section>}
 </main>;
 return <div className="space-y-4">
   {isLegacyCxmsReport(snapshot.report)&&<p role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-900">구형식 수집본입니다. 분해금액·제외 사유 등 일부 정보가 없어 기능이 제한됩니다. 재동기화가 필요합니다.</p>}
   <nav className="flex gap-5 border-b text-sm font-semibold" aria-label="분석 화면">
    {["매출분석","사업 추적"].map((title,i)=><button key={title} className={"border-b-2 px-1 pb-3 "+(tracker===!!i?"border-slate-950 text-slate-950":"border-transparent text-slate-500")} aria-pressed={tracker===!!i} onClick={()=>{if(tracker!==!!i)changeView(!!i)}}>{title}</button>)}
   </nav>
   {tracker?<SavedRevenue through={cutoff} period={period} setPeriod={changePeriod} initialCategory={tracking?initialCategory:"전체"} directory={directory} admin={admin} snapshot={snapshot} selected={picked} onPick={pick}/>:
    <Sales today={today} target={target} month={saleMonth} through={cutoff} period={period} setPeriod={changePeriod} initialCategory={tracking?"전체 매출":initialCategory} directory={directory} admin={admin} snapshot={snapshot} selected={picked} pick={pick}/>}
 </div>;
}

function SavedRevenue({admin,directory,snapshot,selected,initialCategory,onPick,period:fy,setPeriod:year,through}:Props & {snapshot:Snapshot;onPick:(s:string)=>void}){
 const report=snapshot.report;
 const [focus,setFocus]=useState("");
 const [partner,pick]=useState(selected),[term,query]=useState(""),[type,choose]=useState("영업기회"),[product,setProduct]=useState("전체"),[expand,more]=useState(false);
 const [scope,setScope]=useState("전체 실적"),[category,setCategory]=useState(initialCategory??"전체");
 const current=directory.find(p=>p.id===partner);
 const byId=useMemo(()=>new Map(directory.map(p=>[p.id,p.name])),[directory]);
 const all=useMemo(()=>buildProjects(report.rows),[report.rows]);
 const primary=scope==="인벤토리 기준";
 const scoped=all.filter(p=>byId.has(p.id)&&(!partner||partner===p.id)&&projectSearch(p,byId.get(p.id)||"",term));
 const separate=scoped.filter(p=>!p.inventory);
 const selectedProjects=scoped.filter(p=>primary?!!p.inventory:scope==="수주·매출 기준"?!p.inventory:true);
 const years=Array.from(new Set(all.flatMap(p=>primary?(p.inventory?[p.inventory.year]:[]):[p.inventory?.year,...p.orders.map(o=>o.year),...p.sales.map(r=>r.year)].filter((y):y is string=>!!y)))).sort((a,b)=>b.localeCompare(a,"en",{numeric:true}));
 const period=fy==="전체"?selectedProjects:primary?selectedProjects.filter(p=>p.inventory?.year===fy):
    selectedProjects.map(p=>({...p,inventory:p.inventory?.year===fy?p.inventory:undefined,
      orders:p.orders.filter(o=>o.year===fy),sales:p.sales.filter(r=>r.year===fy)}))
      .filter(p=>p.inventory||p.orders.length||p.sales.length);
 const shown=period.filter(p=>category==="전체"||p.category===category).map(p=>({...p,sales:p.sales.filter(s=>(!through||saleWithinCutoff(s,through))&&isCountableSaleValue(s.amount,"전체 매출"))})).filter(p=>p.inventory||p.orders.length||p.sales.length);
 const rows=shown.flatMap(p=>[...(p.inventory?[p.inventory]:[]),...p.orders,...p.sales]);
 
 const categoryOf=new Map(shown.map(p=>[p.key,p.category]));
 const other=summarize(separate);
 const isLegacy=!report.rows.some(hasBreakdown);
 const base=rows.filter(r=>r.type===type);
 const items=base.map(r=>({...r,amount:product==="CONTRABASS"?r.cb:product==="VIOLA"?r.viola:product==="CMP"?r.cmp:r.amount})).filter(r=>product==="전체"||r.amount!==0).sort((a,b)=>(b.amount??0)-(a.amount??0));
 function group(key:(i:Item)=>string){
  const m=new Map<string,Item[]>();
  for(const r of items){const k=key(r);const a=m.get(k)||[];a.push(r);m.set(k,a)}
  return Array.from(m,([id,a])=>({id,count:a.length,value:total(a),missing:a.filter(i=>i.amount==null).length})).sort((a,b)=>(b.value??-Infinity)-(a.value??-Infinity))
 }
 const ranked=group(r=>partner?r.client||"미입력":r.id);
 const timeline=group(r=>type==="영업기회"?r.year+" "+(r.date||"분기 미정"):r.date.slice(0,7)||"미정").sort((a,b)=>a.id.localeCompare(b.id,"ko",{numeric:true}));
 const unit="원";
 const money=(n:number|null)=>n==null?"—":fmt(n);
 function applyCategory(value:string){
   setCategory(value);
   const url=new URL(window.location.href);
   if(value==="솔루션"||value==="유지보수")url.searchParams.set("business",value==="솔루션"?"solution":"maintenance");
   else url.searchParams.delete("business");
   window.history.replaceState(null,"",url.pathname+url.search+url.hash);
 }
 function reset(){setFocus("");year(thisYear());applyCategory("전체");setScope("전체 실적");query("");setProduct("전체");more(false)}
 function select(id:string){onPick(id);setFocus("");pick(id);query("");more(false)}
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
 <span className="text-xs text-slate-500">{g.count}건{g.missing>0&&<small className="block text-amber-800">미입력 {g.missing}</small>}</span><strong className="min-w-16 text-right">{money(g.value)}</strong></button>})}</div>
 }
 function download(){
 const data=[["파트너","사업 구분","유형","프로젝트코드","사업명","고객사","기준연도","분기 또는 일자","상태","코드","금액("+unit+")","제품 필터","유지보수 금액","금액 상태"],...items.map(r=>[byId.get(r.id),categoryOf.get(JSON.stringify([r.id,r.code])),r.type,r.code,r.name,r.client,r.year,r.date,r.stage,r.ref,r.amount,product,r.maintenance,r.amount===null?"미입력":"확인"])];
 const csv=data.map(row=>row.map(v=>{const s=String(v??"");return '"'+(typeof v==="string"&&/^\s*[=+@-]/.test(s)?"'":"")+s.replace(/"/g,'""')+'"'}).join(",")).join("\r\n");
 const link=document.createElement("a");link.href=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));link.download="Partner_Connect_"+scope+"_"+category+"_"+type+".csv";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
 }
 return <main className="space-y-5 pb-12 text-slate-950">
 <section className="relative overflow-hidden rounded-2xl bg-[#151619] px-6 py-4 text-white">
 <svg aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 h-full w-1/2 opacity-30" viewBox="0 0 600 220" preserveAspectRatio="none">{Array.from({length:42},(_,i)=><path key={i} d={`M0 ${230+i*3} C240 ${210-i*5} 270 ${-130+i*9} 430 ${65+i*4} S630 ${200-i*7} 730 -10`} stroke="white" fill="none"/>)}</svg>
 <div className="relative flex flex-wrap items-center justify-between gap-4"><h1 className="text-2xl font-bold tracking-tight">{current?current.name+" · 사업 이력":"파트너 사업 추적"}</h1>
 <div className="flex flex-wrap gap-2">{current&&<Link href={"/dashboard/partners/"+current.id} className={btn+" border-white/40"}>파트너 상세</Link>}
 <ExportButton version={snapshot.version} year={fy} keys={shown.flatMap(p=>[...(p.inventory?[p.inventory]:[]),...p.orders,...p.sales].map(r=>rowKey(p,r)))}/>{admin&&<ImportButton snapshot={snapshot}/>}</div></div>
 <div className="relative mt-3 flex max-w-3xl flex-wrap gap-2">
 <select aria-label="파트너 선택" className="max-w-full rounded-xl bg-white px-3 py-3 text-sm text-black sm:w-56" value={partner} onChange={e=>select(e.target.value)}><option value="">전체 파트너</option>{directory.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
 <label className="flex min-w-48 flex-1 items-center gap-2 rounded-xl bg-white px-4 text-slate-500"><Search size={18}/><input className="min-w-0 flex-1 bg-transparent py-3 text-sm text-black outline-none" type="search" placeholder="파트너명, 고객사, 사업명, 프로젝트코드" value={term} onChange={e=>{query(e.target.value);setFocus("");more(false)}}/></label></div>
 <div className="relative mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-200">
   <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold"><span className="h-2 w-2 rounded-full bg-emerald-300"/>DB 저장 완료</span>
   <span>수집 {stamp(report.time)}</span><span>단위 {unit}</span>
 </div>
 {admin&&<p className="relative mt-3 text-xs text-slate-300">원본 인벤토리 {fmt(report.inventory)}건 · 수주 {fmt(report.orders)}건 · 매출 {fmt(report.sales)}건</p>}
 </section>
 <section className={box+" space-y-3"}>
   <div className="flex flex-wrap items-center justify-between gap-3">
    {tabs(["인벤토리 기준","수주·매출 기준","전체 실적"],scope,v=>{setScope(v);setFocus("");more(false);applyCategory("전체")})}
    <button className="flex items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700" title="기간·파트너·검색·구분을 모두 초기화" onClick={()=>{reset();select("")}}><RotateCcw size={15}/>필터 초기화</button>
   </div>
   <div className="flex flex-wrap items-center gap-3">
    <span className="text-sm font-semibold">사업 구분</span>
    <div className="flex flex-wrap gap-1">{groups.map(g=>{
     const count=g==="전체"?period.length:period.filter(p=>p.category===g).length;
     return <button className={btn+(category===g?" border-black bg-black text-white":" bg-white text-slate-700")} key={g}
       aria-pressed={category===g} onClick={()=>{applyCategory(g);setFocus("");more(false);setProduct("전체")}}>{g} <span className="ml-1 text-xs opacity-80">{count}</span></button>;
    })}</div>
   </div>
   <div className="flex flex-wrap items-center gap-3">
    <span className="text-sm font-semibold">{primary?"인벤토리 예상 수주연도":"기준연도"}</span>
    <Period years={years} value={fy} change={v=>{year(v);setFocus("");more(false)}}/>
   </div>
   <details className="space-y-1 text-xs leading-5 text-slate-600"><summary className="cursor-pointer font-semibold">사업 분류 및 집계 기준</summary>
    {primary?<p>인벤토리 계약업체와 프로젝트 코드를 기준으로 이후 수주·매출을 전 기간 연결합니다. 확도 100%만으로 수주 처리하지 않습니다.</p>:
     <p>수주·매출 기준에서는 수주 또는 매출로 파트너를 식별한 사업을 확인할 수 있습니다. 연도 선택 시 인벤토리 예상 수주연도, 수주일, 매출일을 각각 적용합니다.</p>}
    <p>{isLegacy?"현재는 사업명과 제품금액으로 추정합니다. 유지보수·유지관리·MA 표기와 제품 근거가 모두 있으면 혼합으로 표시합니다.":"유지보수·제품 금액과 계약 유형을 우선 적용합니다. 두 분야가 모두 확인되면 혼합입니다."} 사업별 총액을 한 분야에만 집계합니다.</p>
    {isLegacy&&admin&&<p className="text-amber-800">유지보수 전용 금액은 이번 수집본에 없습니다. 다음 갱신부터 하단의 v3 프로그램을 사용하세요.</p>}
    {primary&&separate.length>0&&<button className="font-semibold underline underline-offset-4" onClick={()=>{setScope("수주·매출 기준");year("전체");applyCategory("전체");setFocus("");more(false)}}>
      별도 실적 보기 · 수주·매출 기준 {separate.length}개 사업 · 매출 {money(other.realized)}원 (전체 연도·분야)
    </button>}
   </details>
 </section>
 <KPIs projects={shown} attached={primary}/>
 <Comparison admin={admin} version={snapshot.version} key={[partner,category,scope,fy,term].join("|")} projects={shown} names={byId} select={select} partner={partner}/>
 <div className="flex flex-wrap items-center justify-between gap-2">
  {tabs(types,type,change)}{type==="영업기회"&&tabs(["전체","CONTRABASS","VIOLA","CMP"],product,setProduct)}
 </div>
 <div className="grid gap-4 xl:grid-cols-2"><section className={box}><h3 className="font-bold">{partner?"고객사":"파트너"}별 금액 순위 · {ranked.length}곳</h3>{bars(ranked)}</section>
 <section className={box}><h3 className="font-bold">{type==="영업기회"?"예상 수주 분기별 금액":"월별 "+type+"금액"}</h3>{bars(timeline,true)}</section></div>
 <section className={box}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{product==="전체"?"":product+" "}{type} 이력 · {items.length}건</h3><button className={btn} disabled={!items.length} onClick={download}>CSV 저장</button></div>
 {focus&&<div className="mt-4 rounded-xl bg-slate-100 p-4 text-base leading-7">
 <div className="flex flex-wrap items-center justify-between gap-2"><strong>사업 이력 · {focus}</strong>
 <div className="flex gap-1.5">{(()=>{const codes=[...new Set(items.map(x=>x.code))],i=codes.indexOf(focus);return <>
 <button disabled={i<=0} className={btn+" flex items-center gap-1 disabled:opacity-40"} onClick={()=>setFocus(codes[i-1])}><ChevronLeft size={15}/>이전 사업</button>
 <button disabled={i<0||i>=codes.length-1} className={btn+" flex items-center gap-1 disabled:opacity-40"} onClick={()=>setFocus(codes[i+1])}>다음 사업<ChevronRight size={15}/></button></>})()}
 <button className={btn} onClick={()=>setFocus("")}>닫기</button></div></div>
 {shown.filter(p=>p.code===focus).map(p=><div key={p.key} className="my-3 space-y-3"><LinkageDetail project={p} partner={byId.get(p.id)||""} admin={admin}/>{admin&&<ProjectRecord project={p} version={snapshot.version}/>}</div>)}
 <p className="my-2 text-xs">선택한 사업의 연결 이력입니다.</p>
 {rows.filter(x=>x.code===focus&&(!partner||x.id===partner)).map((x,i)=><div key={i} className="flex flex-wrap justify-between gap-2 border-t border-slate-200 py-2"><b>{x.type} · {byId.get(x.id)}</b><span>{x.ref}</span><span>{x.date||x.year} · {x.stage}</span><strong>{money(x.amount)} {unit}</strong></div>)}</div>}
 <div className="mt-4 overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-base"><thead className="bg-slate-50 text-slate-600"><tr>{["연동 여부","파트너","사업명 / 코드","사업 구분","고객사","시기","확도·상태",type==="영업기회"?"제품금액":type+"액"].map(h=><th key={h} className="p-3.5 last:text-right">{h}</th>)}</tr></thead>
 <tbody>{items.slice(0,expand?undefined:15).map((r,i)=>{const proj=shown.find(x=>x.id===r.id&&x.code===r.code);return <tr className="border-b border-slate-100" key={i}><td className="whitespace-normal p-3.5">{proj&&<LinkageBadges project={proj} partner={byId.get(r.id)||""}/>}</td><td className="p-3.5"><span className="inline-flex items-center gap-1"><button className="font-semibold hover:underline" title="이 파트너만 보기" onClick={()=>select(r.id)}>{cleanPartnerName(byId.get(r.id)||"")}</button><Link aria-label={(byId.get(r.id)||"파트너")+" 상세"} title="파트너 상세로 이동" className="rounded p-1 text-blue-700 hover:bg-blue-50" href={"/dashboard/partners/"+r.id}><ArrowUpRight size={14}/></Link></span></td><td className="max-w-sm whitespace-normal p-3.5"><button className="text-left text-lg font-bold leading-7 underline underline-offset-4" onClick={e=>{setFocus(r.code);e.currentTarget.closest("section")?.scrollIntoView({block:"start"})}}>{r.name||r.code}</button><div className="text-sm text-slate-600">{r.code} {r.ref!==r.code?r.ref:""}</div></td><td className="p-3.5">{categoryOf.get(JSON.stringify([r.id,r.code]))}</td><td className="p-3.5">{r.client}</td><td className="p-3.5">{r.type!=="영업기회"||r.date.includes("-")?r.date:r.year+" "+r.date}</td><td className="p-3.5">{r.stage}</td><td className="p-3.5 text-right text-lg font-bold tabular-nums">{r.amount===null?"미입력":money(r.amount)}</td></tr>})}</tbody></table></div>
 {items.length>15&&<button className={btn+" mt-3"} onClick={()=>more(!expand)}>{expand?"접기":"전체 보기"}</button>}</section>
 <div className="space-y-1 text-sm leading-6 text-slate-600">
 <p>인벤토리 계약업체는 후보로만 사용합니다. 결재완료 수주만 집계하고, 실제 매출처 또는 결재완료 수주 계약업체가 파트너와 일치하는 매출만 귀속합니다. 근거가 부족하거나 상충하는 매출은 원장 확인 대상으로 보류합니다. 수주·매출은 총액 기준입니다. 효성으로 시작하는 명칭은 효성인포메이션시스템에 포함합니다.</p>{admin&&<p>전체 제외 행 · 연결 불가 {report.skipped.unmatched} · 파트너 상충 {report.skipped.conflict} · 식별코드 누락 또는 중복 {report.skipped.invalid} · 결재 전 {report.skipped.pending}</p>}
 <p>제품 필터는 하단 영업기회 분석에만 적용됩니다. 금액이 없는 건은 미입력으로 표시하며 매출액이나 예상액으로 대체하지 않습니다.</p></div> {admin&&<Setup version={snapshot.version}/>}
 {admin&&<details className="rounded-xl border bg-white px-4 py-3 text-sm">
 <summary className="cursor-pointer font-semibold">전체 실적 검증 · {report.checks.some(c=>c.missing)?"금액 누락 확인 필요":"집계액과 제외액의 합이 원본과 일치"} · 수주 {report.checks[0].excluded}건 / 결재완료 매출 {report.checks[1].excluded}건 제외</summary>
 <p className="my-3 text-xs text-slate-600">수주·매출 기준 사업을 포함한 필터 적용 전 기준입니다. 미입력 건은 집계 금액에서 제외합니다. 매출 {report.sales}건 중 결재 전 {report.sales-report.checks[1].count}건은 대조 대상에서 뺐습니다. 업체 미일치, 중복, 연결 불가 등으로 제외한 내역은 별도 표시합니다.</p>
 <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-right tabular-nums"><thead className="bg-slate-50"><tr>{["구분","원본 건수","원본 금액","집계 건수","집계 금액","제외 건수","제외 금액","금액 누락"].map(h=><th key={h} className="p-2 first:text-left">{h}</th>)}</tr></thead>
 <tbody>{report.checks.map((c,k)=><tr key={c.type}><td className="p-2 text-left">{c.type}</td>{[c.count,c.original,c.included,total(report.rows.filter(r=>r.type===(k?"매출":"수주"))),c.excluded,c.outside,c.missing].map((x,i)=><td className="p-2" key={i}>{money(x)}</td>)}</tr>)}</tbody></table></div>
 </details>}
</main>;
}

