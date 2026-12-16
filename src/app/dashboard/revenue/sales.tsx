import {Fragment,useMemo,useState} from "react";
import {ChevronDown,ChevronRight,Download,Search} from "lucide-react";
import Link from "next/link";
import type {Partner,Snapshot} from "./model";
import {buildProjects,format as fmt,hasBreakdown,type Project} from "./projects";
import {analyze,aggregate,modes,salesRef,sum,type Mode} from "./sales-data";
import {Setup} from "./pc-sync";
import {ImportButton} from "./import-button";
import {ProjectRecord} from "./project-record";

const box="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const control="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800";
const secondary="text-xs leading-5 text-slate-500";
const dateTime=(time:string)=>new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(time));
type Props={initialCategory?:string;admin:boolean;directory:Partner[];snapshot:Snapshot;selected:string;pick:(value:string)=>void};
export function Sales({initialCategory,admin,directory,snapshot,selected,pick}:Props){
 const [mode,change]=useState<Mode>(initialCategory==="유지보수"||initialCategory==="전체 매출"?initialCategory:"솔루션");
 const [scope,setScope]=useState("등록 사업"),[year,setYear]=useState(""),[term,query]=useState(""),[product,choose]=useState("");
 const [focus,open]=useState("");
 const projects=useMemo(()=>buildProjects(snapshot.report.rows),[snapshot.report.rows]);
 const names=useMemo(()=>new Map(directory.map(d=>[d.id,d.name])),[directory]);
 const years=[...new Set(projects.flatMap(p=>p.sales.map(s=>s.year)))].sort().reverse();
 const {result,candidates,unknown}=analyze(projects,names,selected,year,mode,scope,term);
 const grouped=aggregate(result,g=>g.label);
 const shown=result.filter(g=>!product||product===g.label);
 const lines=shown.flatMap(g=>g.lines);
 const total=sum(lines);
 const partners=aggregate(shown,g=>g.p.id);
 const heading=mode==="솔루션"?"제품 매출":mode==="유지보수"?"유지보수 매출":"전체 매출";
 function partner(id:string){pick(id);choose("");open("");query("");const url=new URL(window.location.href);
   if(id)url.searchParams.set("partner",id);else url.searchParams.delete("partner");
   window.history.replaceState(null,"",url.pathname+url.search);
 }
 function selectMode(next:Mode){
   change(next);choose("");open("");
   const url=new URL(window.location.href);
   url.searchParams.set("business",next==="유지보수"?"maintenance":next==="솔루션"?"solution":"all");
   window.history.replaceState(null,"",url.pathname+url.search);
 }
 function download(){
   const data=[["파트너","사업명","프로젝트 코드","사업 고객사","매출처","매출일","매출 코드 / 회차","등록 제품 (참고)",heading+" (원)"],
    ...shown.flatMap(g=>g.lines.map(({item:s,value})=>[names.get(g.p.id),g.p.name,g.p.code,g.p.client,s.buyer,s.date,salesRef(s),mode==="솔루션"?g.label:"",value]))];
   const csv=data.map(row=>row.map(v=>{const t=String(v??"");return '"'+(typeof v==="string"&&/^\s*[=+@-]/.test(t)?"'":"")+t.replace(/"/g,'""')+'"'}).join(",")).join("\r\n");
   const link=document.createElement("a");link.href=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
   link.download="Partner_Connect_"+heading+"_"+(year||"전체기간")+".csv";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
 }
 function rank(title:string,entries:typeof partners,kind:"product"|"partner"|"project"){
   const max=Math.max(1,...entries.map(x=>Math.abs(x.value??0)));
   return <section className={box+" min-w-0"}>
     <h2 className="mb-3 text-base font-bold">{title} <span className={secondary}>{entries.length}</span></h2>
     <div className="max-h-56 overflow-auto">
       {entries.map(({id,count,value})=>{
         const p=shown.find(g=>g.p.key===id)?.p;
         const label=kind==="partner"?names.get(id):kind==="project"?p?.name||p?.code:id;
         const active=kind==="product"&&product===id;
         return <button key={id} className={"block w-full rounded-lg px-2 py-2 text-sm hover:bg-slate-50 "+(active?"bg-blue-50 text-blue-800":"")}
          onClick={()=>{
            if(kind==="partner")partner(id);
            if(kind==="product"){choose(active?"":id);open("")}
            if(kind==="project"){open(id);document.getElementById("sale-"+encodeURIComponent(id))?.scrollIntoView({block:"center"})}
          }}>
           <span className="flex items-baseline justify-between gap-2"><span className="truncate font-medium" title={label}>{label}</span>
             <span className="shrink-0 font-bold tabular-nums"><span className={secondary+" mr-2 font-normal"}>{count}건</span>{fmt(value)}</span>
           </span>
           <span className="mt-1.5 block h-1.5 overflow-hidden rounded bg-slate-100"><span className={"block h-full rounded "+((value??0)<0?"bg-rose-500":kind==="product"?"bg-blue-600":"bg-slate-800")} style={{width:(Math.abs(value??0)*100/max)+"%"}}/></span>
         </button>;
       })}
     </div>
   </section>;
 }
 function record(p:Project){
   return admin?<ProjectRecord key={p.key} project={p} version={snapshot.version}/>:null;
 }
 return <main className="space-y-4 pb-12 text-slate-950">
  <section className="relative overflow-hidden rounded-2xl bg-[#151619] p-6 text-white">
    <svg aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 h-full w-1/2 opacity-30" viewBox="0 0 600 220" preserveAspectRatio="none">{Array.from({length:40},(_,i)=><path key={i} d={`M0 ${230+i*3} C240 ${210-i*5} 270 ${-130+i*9} 430 ${65+i*4} S630 ${200-i*7} 730 -10`} stroke="white" fill="none"/>)}</svg>
    <div className="relative flex flex-wrap items-center justify-between gap-3">
     <h1 className="text-2xl font-bold tracking-tight">{selected?names.get(selected)+" · 매출분석":"파트너 매출분석"}</h1>
     <div className="flex flex-wrap items-center gap-2">{selected&&<Link className={control} href={"/dashboard/partners/"+selected}>파트너 상세</Link>}{admin&&<ImportButton snapshot={snapshot}/>}</div>
    </div>
    <div className="relative my-4 flex max-w-4xl flex-wrap gap-2">
      <select aria-label="파트너" className={control+" max-w-full sm:w-56"} value={selected} onChange={e=>partner(e.target.value)}>
        <option value="">전체 파트너</option>{directory.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <label className="flex min-w-44 flex-1 items-center gap-2 rounded-lg bg-white px-3 text-slate-500"><Search size={17}/><input type="search" className="min-w-0 flex-1 bg-transparent py-2 text-sm text-slate-950 outline-none" placeholder="사업명, 프로젝트 코드, 파트너, 고객사" value={term} onChange={e=>{query(e.target.value);open("");choose("")}}/></label>
    </div>
    <p className="relative text-xs text-slate-300">CXMS 결재완료 매출　·　{dateTime(snapshot.report.time)} 수집　·　단위 원</p>
  </section>
  <div className="flex flex-wrap items-center justify-between gap-3">
    <div className="flex gap-1">{modes.map(m=><button key={m} aria-pressed={mode===m} className={control+(m===mode?" !border-slate-950 !bg-slate-950 !text-white":"")} onClick={()=>selectMode(m)}>{m}</button>)}</div>
    <div className="flex flex-wrap gap-2">
      <select aria-label="매출 연도" className={control} value={year} onChange={e=>{setYear(e.target.value);open("");choose("")}}><option value="">전체 매출 연도</option>{years.map(y=><option key={y}>{y}</option>)}</select>
      <select aria-label="사업 범위" className={control} value={scope} onChange={e=>{setScope(e.target.value);open("");choose("")}}>{["등록 사업","미연결 사업","전체 사업"].map(s=><option key={s}>{s}</option>)}</select>
      <button className={control} onClick={()=>{partner("");setYear("");setScope("등록 사업")}}>필터 초기화</button>
    </div>
  </div>
  <section className={box}>
    <div className="grid grid-cols-3 gap-4 md:grid-cols-5">
      <div className="col-span-3"><h2 className="text-sm font-semibold text-slate-600">{heading}액 {product&&" · "+product}</h2>
        <div className="mt-1 break-words text-3xl font-bold tracking-tight tabular-nums">{total==null?unknown?"금액 미수집":"—":fmt(total)+"원"}</div></div>
      <div><span className={secondary}>매출 건수</span><p className="text-xl font-bold">{unknown&&!lines.length?"—":lines.length+"건"}</p></div>
      <div><span className={secondary}>사업 수</span><p className="text-xl font-bold">{unknown&&!shown.length?"—":shown.length+"개"}</p></div>
    </div>
    <div className="mt-4 border-t pt-3 text-sm leading-6 text-slate-600">
      <p>오케스트로가 CXMS에서 결재를 완료한 매출입니다. 입금 여부와 파트너 지급액은 이 자료로 확인할 수 없습니다.</p>
      {mode==="솔루션"&&<p>제품 금액만 합산합니다. 제품명은 사업에 등록된 정보로, 매출 전표의 실제 품목은 확인되지 않습니다. 복수 제품은 한 묶음으로 표시합니다.</p>}
      {mode==="유지보수"&&<p>매출에 별도로 기재된 유지보수 금액만 합산합니다.</p>}
      {mode==="전체 매출"&&<p>제품·상품·용역·유지보수를 포함한 매출 총액입니다.</p>}
      <p className={secondary}>등록 사업은 프로젝트에 등록된 계약업체 기준입니다. 매출처와 다를 수 있습니다. 연도는 매출일 기준입니다.</p>
    </div>
  </section>
  {unknown>0&&<div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">현재 자료의 매출 {unknown}건에는 유지보수 금액 항목이 없습니다. {admin?"아래 ‘회사 PC에서 CXMS 갱신’에서 v3로 갱신해 주세요.":"관리자 갱신이 필요합니다."} 사업명으로 찾은 후보는 합계에 넣지 않았습니다.</div>}
  {shown.length>0&&<div className="grid gap-4 xl:grid-cols-2">
    {mode==="솔루션"?rank("등록 제품 조합별 매출 · 참고",grouped,"product"):rank("사업별 매출",aggregate(shown,g=>g.p.key),"project")}
    {selected&&mode==="솔루션"?rank("사업별 매출",aggregate(shown,g=>g.p.key),"project"):rank("파트너별 매출",partners,"partner")}
  </div>}
  <section className={box}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">{heading} 사업별 내역 {product&&<button className={control} onClick={()=>choose("")}>{product} ×</button>}</h2>
      <button disabled={!lines.length} className={control+" flex items-center gap-2 disabled:opacity-40"} onClick={download}><Download size={15}/>매출 CSV</button></div>
    {shown.length===0?<p className="py-6 text-center text-sm text-slate-500">{unknown?"유지보수 금액을 확인한 사업이 없습니다.":"선택한 조건에 해당하는 매출이 없습니다."}</p>:
    <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm">
      <thead className="bg-slate-50 text-xs text-slate-600"><tr>{["사업명 / 코드","파트너","사업 고객사",...(mode==="솔루션"?["등록 제품 · 참고"]:[]),"최근 매출일","건수",heading+"액"].map(x=><th className="p-3 last:text-right" key={x}>{x}</th>)}</tr></thead>
      <tbody>{shown.map(({p,label,latest,value,lines:parts})=>{
        const active=focus===p.key;
        return <Fragment key={p.key}><tr id={"sale-"+encodeURIComponent(p.key)} className={"border-b border-slate-100 "+(active?"bg-blue-50":"hover:bg-slate-50")}>
          <td className="max-w-sm p-3"><button className="flex gap-2 text-left font-semibold hover:underline" aria-expanded={active} onClick={()=>open(active?"":p.key)}>
            {active?<ChevronDown className="shrink-0" size={16}/>:<ChevronRight className="shrink-0" size={16}/>}
            <span>{p.name||"사업명 미입력"}<span className={secondary+" block font-normal"}>{p.code}</span></span></button></td>
          <td className="p-3"><button className="text-left hover:underline" onClick={()=>partner(p.id)}>{names.get(p.id)}</button></td>
          <td className="p-3">{p.client||"—"}</td>{mode==="솔루션"&&<td className="max-w-44 p-3 text-xs font-medium text-blue-800">{label}</td>}
          <td className="whitespace-nowrap p-3">{latest||"—"}</td><td className="p-3">{parts.length}</td><td className="p-3 text-right font-bold tabular-nums">{fmt(value)}</td>
        </tr>
        {active&&<tr><td colSpan={mode==="솔루션"?7:6} className="bg-slate-50 p-4">
          <div className="text-xs font-semibold text-slate-500">결재완료 매출 상세　·　{p.code}</div>
          {parts.map(({item:s,value:v},k)=><div key={k} className="border-b py-3">
            <div className="flex flex-wrap justify-between gap-3"><span>{s.date}　·　매출 코드 / 회차　{salesRef(s)}</span><span>매출처　{s.buyer||"미수집"}</span><strong>{heading}　{fmt(v)}원</strong></div>
            {mode==="전체 매출"&&hasBreakdown(s)&&<p className={secondary}>제품 {fmt(s.product)}　상품 {fmt(s.goods)}　용역 {fmt(s.service)}　유지보수 {fmt(s.maintenance)}</p>}
          </div>)}
          {record(p)}
        </td></tr>}
        </Fragment>;
      })}</tbody>
    </table></div>}
  </section>
  {!!candidates.length&&<section className={box}><h3 className="font-bold">유지보수 후보 사업 · {candidates.length}개</h3>
    <p className={secondary}>결재완료 매출이 있고 사업명에 유지보수·유지관리·MA 표기가 있는 사업입니다. 금액은 확인 전입니다.</p>
    {candidates.map(p=><div className="border-b py-3 text-sm" key={p.key}>
      <button className="w-full text-left hover:underline" aria-expanded={focus===p.key} onClick={()=>open(focus===p.key?"":p.key)}>{p.name}　·　{names.get(p.id)}</button>
      {focus===p.key&&<div className="mt-2">{p.code}　·　{p.client}　·　매출일 {p.sales.filter(s=>!year||s.year===year).map(s=>s.date).join(", ")}{record(p)}</div>}
    </div>)}
  </section>}
  {admin&&<Setup/>}
 </main>;
}
