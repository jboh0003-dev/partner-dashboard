import {useMemo,useState} from "react";
import {ChevronDown,ChevronRight,ChevronLeft,Download,Search,RotateCcw,BookOpen,RefreshCw,CheckCircle2,X,ArrowUpRight} from "lucide-react";
import Link from "next/link";
import type {Partner,Snapshot} from "@/lib/cxms/model";
import {buildProjects} from "@/lib/cxms/projects";
import {formatAmount as fmt,sumNullable} from "@/lib/cxms/amounts";
import {analyze,aggregate,modes,salesRef,missing,matches,type Mode} from "@/lib/cxms/sales-data";
import {isCountableSaleValue,saleWithinCutoff} from "@/lib/cxms/sales-policy";
import {Setup} from "./pc-sync";
import {ImportButton} from "./import-button";
import {SaleDetail} from "./sale-detail";
import {ProjectRecord} from "./project-record";
import {Period,thisYear} from "./period";
import {Ledger,csv} from "./ledger";
import {LinkageBadges,LinkageDetail,cleanPartnerName} from "./linkage";

const box="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm";
const field="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base font-semibold text-slate-800 hover:border-slate-400";
const muted="text-sm leading-6 text-slate-500";
const stamp=(time:string)=>new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(time));
const labels:Record<Mode,string>={"솔루션":"솔루션 매출","유지보수":"유지보수 매출","전체 매출":"전체 매출"};
type Props={today:string;target?:{key:string;ref:string};through?:string;month?:string;period:string;setPeriod:(s:string,future?:boolean)=>void;initialCategory?:string;admin:boolean;directory:Partner[];snapshot:Snapshot;selected:string;pick:(v:string)=>void};
export function Sales({today,target,month,through,period:year,setPeriod,initialCategory,admin,directory,snapshot,selected,pick}:Props){
 const [mode,change]=useState<Mode>(initialCategory==="유지보수"||initialCategory==="솔루션"?initialCategory:"전체 매출");
 const [scope,setScope]=useState("전체"),[term,query]=useState(""),[product,choose]=useState("");
 const [focus,open]=useState(target?.key||""),[sort,order]=useState(month?"금액순":"최근순"),[rank,by]=useState("파트너"),[ledger,showLedger]=useState(""),[sync,showSync]=useState(false);
 const allProjects=useMemo(()=>buildProjects(snapshot.report.rows),[snapshot.report.rows]);
 const projects=useMemo(()=>month||through?allProjects.map(p=>({...p,
   sales:p.sales.filter(s=>(!month||s.date.startsWith(month+"-"))&&(!through||saleWithinCutoff(s,through)))
 })):allProjects,[allProjects,month,through]);
 const names=useMemo(()=>new Map(directory.map(d=>[d.id,d.name])),[directory]);
 const years=[...new Set(allProjects.flatMap(p=>p.sales.map(s=>s.year)))];
 const seen=new Set(projects.filter(p=>p.sales.length).map(p=>p.id));
 const available=directory.filter(d=>seen.has(d.id));
 const get=(m:Mode,which:string)=>analyze(projects,names,selected,year,m,which,term);
 const totals=modes.map(m=>{
   const data=get(m,"전체");
   const lines=data.result.flatMap(g=>g.lines);
   return {m,data,lines,value:sumNullable(lines.map(x=>x.value)),unlinked:data.result.reduce((n,g)=>n+g.lines.filter(l=>missing(g.p,l.item)).length,0)};
 });
 const base=totals.find(t=>t.m===mode)!;
 const {result,candidates,unknown}=scope==="전체"?base.data:get(mode,scope);
 const grouped=aggregate(result,g=>g.label);
 const shown=result.filter(g=>!product||product===g.label);
 if(sort==="금액순")shown.sort((a,b)=>(b.value??-Infinity)-(a.value??-Infinity));
 const lines=shown.flatMap(g=>g.lines);
 const total=sumNullable(lines.map(x=>x.value));
 const heading=labels[mode];
 const partners=aggregate(shown,g=>g.p.id);
 const rankType=selected?"고객사":rank==="제품"&&mode!=="솔루션"?"파트너":rank;
 const entries=rankType==="제품"?grouped:rankType==="고객사"?aggregate(shown,g=>g.p.client||"미입력"):partners;
 const maximum=Math.max(1,...entries.map(x=>Math.abs(x.value??0)));
 const title=(id:string)=>cleanPartnerName(names.get(id)||"기존 파트너");
 function clear(){open("");choose("")}
 function partner(id:string){
   pick(id);clear();query("");by("파트너");
   const url=new URL(window.location.href);
   url.searchParams.delete("project");url.searchParams.delete("sale");
   if(id)url.searchParams.set("partner",id);else url.searchParams.delete("partner");
   window.history.replaceState(null,"",url.pathname+url.search);
 }
 function selectMode(next:Mode){
   change(next);clear();setScope("전체");
   const url=new URL(window.location.href);
   url.searchParams.delete("project");url.searchParams.delete("sale");
   url.searchParams.set("business",next==="유지보수"?"maintenance":next==="솔루션"?"solution":"all");
   window.history.replaceState(null,"",url.pathname+url.search);
 }
 function reset(){partner("");selectMode("전체 매출");setPeriod(thisYear());order("최근순");query("");by("파트너");setScope("전체");choose("");open("")}
 const annual=selected&&year===today.slice(0,4)&&(month||mode!=="전체 매출"||through!==today||term||scope!=="전체")
   ?allProjects.filter(p=>p.id===selected).flatMap(p=>p.sales.filter(s=>s.year===year&&saleWithinCutoff(s,today)&&isCountableSaleValue(s.amount,"전체 매출")).map(item=>({item,value:item.amount})))
   :[];
 function download(){
   csv([["파트너","사업명","프로젝트 코드","사업 고객사","매출처","매출일","매출 코드 / 회차","등록 제품 (참고)","연결 상태",heading+" (원)"],
    ...shown.flatMap(g=>g.lines.map(({item:s,value})=>[title(g.p.id),g.p.name,g.p.code,g.p.client,s.buyer,s.date,salesRef(s),mode==="솔루션"?g.label:"",missing(g.p,s)||"연결 완료",value]))],
    "Partner_Connect_"+heading+"_"+(month||year));
 }
 if(admin&&ledger)return <Ledger snapshot={snapshot} projects={allProjects} names={names} period={ledger==="review"?"전체":year} reviewOnly={ledger==="review"} close={()=>showLedger("")}/>;
 return <main className="min-w-0 space-y-4 pb-12 text-slate-950">
  <header className="flex flex-wrap items-center justify-between gap-3">
   <div className="flex flex-wrap items-center gap-3">
    <h1 className="text-2xl font-bold tracking-tight">{selected?title(selected):"파트너 매출"}</h1>
    {selected&&<Link href={"/dashboard/partners/"+selected} className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700">파트너 상세<ArrowUpRight size={15}/></Link>}
    {!!annual.length&&<Link prefetch={false} href={"/dashboard/revenue?business=all&partner="+encodeURIComponent(selected)+"&through="+today}
      className="inline-flex flex-wrap items-center gap-x-2 rounded-lg bg-blue-50 px-3 py-2 text-sm font-bold text-blue-800 hover:bg-blue-100">
       {title(selected)} 올해 전체 매출 <span className="tabular-nums">{annual.length}건 · {fmt(sumNullable(annual.map(x=>x.value)))}원</span><ArrowUpRight size={15}/>
    </Link>}
    <span className={muted}>CXMS 결재완료 · {stamp(snapshot.report.time)} 기준</span>
   </div>
   <div className="flex flex-wrap items-center gap-2">
    {admin&&<><Link className={field} href="/dashboard/revenue/vrb">VRB 연동</Link><Link className={field+" bg-blue-50 text-blue-800"} href="/dashboard/revenue/raw">원본 매출 · 연결 관리</Link><button className={field+" flex items-center gap-2"} onClick={()=>showLedger("all")}><BookOpen size={16}/>매출 원장</button>
    <button className={field+" flex items-center gap-2"} aria-expanded={sync} onClick={()=>showSync(!sync)}><RefreshCw size={15}/>갱신</button></>}
    <button className={field+" flex items-center gap-2"} onClick={download} disabled={!lines.length}><Download size={16}/>CSV</button>
   </div>
  </header>
  {admin&&sync&&<div className="space-y-2"><Setup open/><div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white">저장해 둔 CXMS 파일로 갱신<ImportButton snapshot={snapshot}/></div></div>}
  <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-sm backdrop-blur">
    <Period years={years} value={year} change={v=>{setPeriod(v);clear()}}/>
    {month?<button className="flex items-center gap-2 rounded-lg bg-blue-100 px-3 py-2 text-sm font-bold text-blue-900" onClick={()=>{setPeriod(year);clear()}} aria-label="매출월 필터 해제">{month.slice(0,4)}년 {Number(month.slice(5))}월{through?.startsWith(month)?" "+Number(through.slice(8))+"일까지":""}<X size={15}/></button>:through&&<button className="flex items-center gap-2 rounded-lg bg-blue-100 px-3 py-2 text-sm font-bold text-blue-900" onClick={()=>{setPeriod(year,true);clear()}} aria-label="이후 매출일 포함">{through.replaceAll("-",".")}까지<X size={15}/></button>}
    {!through&&!month&&year===today.slice(0,4)&&<button className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800" onClick={()=>{setPeriod(year);clear()}}>오늘까지 보기</button>}
    <select aria-label="파트너 선택" className={field+" h-11 max-w-full sm:w-52"} value={selected} onChange={e=>partner(e.target.value)}>
      <option value="">전체 파트너</option>
      <optgroup label="매출 이력 있음">{available.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
      <optgroup label="그 외 파트너">{directory.filter(d=>!seen.has(d.id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
    </select>
    <label className="flex h-11 min-w-44 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-500 focus-within:border-blue-500">
      <Search size={17}/><input type="search" aria-label="매출 검색" className="min-w-0 flex-1 bg-transparent text-sm text-slate-950 outline-none" placeholder="파트너 · 매출처 · 사업명 · 수주/매출 코드" value={term} onChange={e=>{query(e.target.value);clear()}}/>
    </label>
    <button title="기간·파트너·검색·구분을 모두 초기화" aria-label="필터 초기화" className="flex h-11 items-center gap-1.5 rounded-lg bg-slate-950 px-4 text-sm font-bold text-white hover:bg-blue-700" onClick={reset}><RotateCcw size={16}/> 필터 초기화</button>
  </div>
  <div className="grid gap-3 md:grid-cols-3">
    {totals.map(({m,data,lines:all,value,unlinked})=>{
      const active=m===mode,empty=data.unknown>0&&value==null;
      return <button key={m} aria-pressed={active} onClick={()=>selectMode(m)} className={"rounded-2xl border px-5 py-4 text-left shadow-sm transition "+(active?"border-slate-950 bg-[#131925] text-white":"border-slate-200 bg-white hover:border-blue-400")}>
       <span className="flex items-center justify-between gap-2 text-sm font-semibold">{labels[m]}{active?<CheckCircle2 size={18} className="text-blue-300"/>:<ChevronRight size={17} className="text-slate-400"/>}</span>
       <strong className={"my-1 block break-words text-2xl tracking-tight tabular-nums xl:text-[27px] "+(empty?"!text-xl":"")}>{empty?"금액 미수집":value==null?"내역 없음":fmt(value)+"원"}</strong>
       <span className={"block text-sm "+(active?"text-slate-300":"text-slate-600")}>{empty?"후보 사업 "+data.candidates.length+"개 보기":fmt(all.length)+"건 · "+data.result.length+"개 사업"+(unlinked?" · 미연결 "+unlinked+"건 포함":"")}</span>
      </button>;
    })}
  </div>
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div className="flex flex-wrap gap-1">
    {["전체","미연결","연결 완료"].map((v,i)=><button key={v} onClick={()=>{clear();setScope(v)}} aria-pressed={scope===v}
      className={"rounded-lg px-3 py-2 text-sm font-bold "+(scope===v?"bg-blue-100 text-blue-800":"text-slate-600 hover:bg-slate-100")}>{i===0?"전체":v} {base.data.unknown&&!base.lines.length?"":[base.lines.length,base.unlinked,base.lines.length-base.unlinked][i]+"건"}</button>)}
    <select aria-label="미연결 세부 조건" className={field} value={scope.endsWith(" 미연결")?scope:""} onChange={e=>{setScope(e.target.value||"미연결");clear()}}>
      <option value="">미연결 유형</option><option>수주 미연결</option><option>인벤토리 미연결</option>
    </select>
   </div>
   {admin&&!!snapshot.report.checks[1]?.excluded&&<button className="text-sm font-medium text-slate-600 underline underline-offset-4" onClick={()=>showLedger("review")}>파트너 집계 외 {fmt(snapshot.report.checks[1].excluded)}건 · 전체 기간{!snapshot.report.review?" (합계만)":""} 보기</button>}
  </div>
  {unknown>0&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
    <span>매출 {unknown}건에 유지보수 금액이 없어 사업명으로 찾은 후보를 별도로 표시합니다.</span>
    {admin&&<button className={field} onClick={()=>{showSync(true);window.scrollTo({top:0,behavior:"smooth"})}}>갱신 방법</button>}
  </div>}
  <div className={"grid items-start gap-4 "+(shown.length?"xl:grid-cols-[minmax(0,1fr)_minmax(280px,25%)]":"")}>
   <section className={box+" overflow-hidden"}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
      <div><h2 className="text-lg font-bold">{month&&Number(month.slice(5))+"월 "}{heading} · {shown.length}개 사업</h2>
       <p className="text-base font-bold tabular-nums text-blue-800">{lines.length?lines.length+"건　"+(total==null?"미입력":fmt(total)+"원"):""}</p></div>
      <div className="flex items-center gap-2">
       {mode==="솔루션"&&!!grouped.length&&<select aria-label="등록 제품" className={field+" max-w-40"} value={product} onChange={e=>{choose(e.target.value);open("")}}>
        <option value="">등록 제품 전체</option>{grouped.map(g=><option key={g.id} value={g.id}>{g.id} ({g.count})</option>)}
       </select>}
       <select aria-label="정렬" className={field} value={sort} onChange={e=>order(e.target.value)}><option>최근순</option><option>금액순</option></select>
      </div>
    </div>
    {!!product&&<button className="mx-4 mt-2 inline-flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-1 text-sm text-blue-800" onClick={()=>choose("")}>{product}<X size={14}/></button>}
    {!shown.length&&!candidates.length&&<div className="space-y-3 px-5 py-9 text-center text-sm text-slate-600">
      <p>선택한 조건에 해당하는 매출이 없습니다.</p>
      <button className={field} onClick={()=>{setPeriod("전체");selectMode("전체 매출");query("")}}>전체 기간 매출 보기</button>
    </div>}
    {!!shown.length&&<div className="max-h-[65vh] overflow-y-auto">
     <div className="sticky top-0 z-10 hidden grid-cols-[minmax(0,1fr)_21%_24%] gap-4 bg-slate-100 px-5 py-3 text-sm font-bold text-slate-600 md:grid">
       <span>사업명 / 최근 매출일</span><span>파트너 / 고객사</span><span className="text-right">{heading}액 (원)</span>
     </div>
     {shown.map(({p,label,latest,value,lines:parts},index)=>{
       const active=focus===p.key;
       const targetHere=target?.key===p.key&&parts.some(l=>l.item.ref===target.ref);
       const unlinked=parts.filter(l=>missing(p,l.item)).length;
       return <article key={p.key} className="border-b border-slate-100 last:border-0">
         <button className={"grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-5 text-left md:grid-cols-[minmax(0,1fr)_21%_24%] md:px-5 "+(active?"bg-blue-50":"hover:bg-slate-50")} aria-expanded={active} onClick={()=>open(active?"":p.key)}>
           <span className="flex min-w-0 items-start gap-2">
            {active?<ChevronDown size={22} className="mt-1 shrink-0 text-blue-700"/>:<ChevronRight size={22} className="mt-1 shrink-0 text-slate-400"/>}
            <span className="min-w-0">
              <LinkageBadges project={p} partner={title(p.id)}/>
              <strong className="mt-2 block break-words text-lg leading-7">{p.name||p.code||"사업명 미확인"}</strong>
              <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
               <span>{latest||"날짜 미확인"}</span>
               {mode==="솔루션"&&<span className="rounded bg-blue-50 px-1.5 py-0.5 font-bold text-blue-800">{label}</span>}
               {!!unlinked&&<span className="rounded bg-amber-50 px-1.5 py-0.5 font-bold text-amber-800">미연결 {unlinked}건</span>}
              </span>
            </span>
           </span>
           <span className="col-span-2 min-w-0 break-words pl-8 text-base md:col-span-1 md:pl-0"><b>{title(p.id)}</b><span className="ml-2 text-slate-600 md:ml-0 md:mt-1 md:block md:text-sm">{p.client}</span></span>
           <span className="col-start-2 row-start-1 text-right md:col-start-3">
            <b className="break-words text-lg tabular-nums">{fmt(value)}</b><span className={muted+" block"}>{parts.length}건</span>
           </span>
         </button>
         {active&&<div className="space-y-3 bg-slate-50 px-5 pb-5 pt-4 text-base">
           <div className="flex flex-wrap items-center justify-between gap-2">
             <b>{p.code} · 결재완료 <span className="ml-1 text-xs font-semibold text-slate-500">{index+1} / {shown.length}</span></b>
             <div className="flex flex-wrap items-center gap-1.5">
               <button disabled={index===0} className={field+" flex items-center gap-1 disabled:opacity-40"} onClick={()=>open(shown[index-1].p.key)}><ChevronLeft size={15}/>이전 사업</button>
               <button disabled={index===shown.length-1} className={field+" flex items-center gap-1 disabled:opacity-40"} onClick={()=>open(shown[index+1].p.key)}>다음 사업<ChevronRight size={15}/></button>
               <button className={field} onClick={()=>partner(p.id)}>{title(p.id)}만 보기</button>
               <Link className={field+" inline-flex items-center gap-1 text-blue-700"} href={"/dashboard/partners/"+p.id}>파트너 상세<ArrowUpRight size={14}/></Link>
               <button className={field} onClick={()=>open("")}>닫기</button>
             </div>
           </div>
           <LinkageDetail project={p} partner={title(p.id)} admin={admin}/>
           {parts.map(({item:s,value:v},k)=>{
             const selectedSale=!!targetHere&&target?.ref===s.ref;
             return <SaleDetail key={s.ref} project={p} sale={s} value={v} mode={mode} partner={title(p.id)}
               version={snapshot.version} admin={admin} partnerId={p.id} expanded={targetHere?selectedSale:k===0} targeted={selectedSale}/>;
           })}
         </div>}
       </article>;
     })}
    </div>}
    {!!candidates.length&&<div className="px-5 py-4">
     <h3 className="mb-2 font-bold">유지보수 후보 · {candidates.length}개 사업</h3>
     {candidates.map(p=><article key={p.key} className="border-t py-4 text-base">
       <button className="w-full text-left font-semibold hover:underline" aria-expanded={focus===p.key} onClick={()=>open(focus===p.key?"":p.key)}><LinkageBadges project={p} partner={title(p.id)}/><span className="mt-2 block text-lg">{p.name}</span><span className={muted+" block"}>{title(p.id)} · {p.client} · {p.code}</span></button>
       {focus===p.key&&<div className="mt-3 space-y-3"><LinkageDetail project={p} partner={title(p.id)} admin={admin}/><p>매출일　{p.sales.filter(s=>(year==="전체"||s.year===year)&&matches(scope,missing(p,s))).map(s=>s.date).join(", ")}{admin&&<ProjectRecord project={p} version={snapshot.version}/>}</p></div>}
     </article>)}
    </div>}
   </section>
   {!!shown.length&&<aside className={box+" p-4"}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">{rankType}별 매출</h2>{rankType==="파트너"&&<span className="text-xs text-slate-500">이름 클릭 = 필터 · ↗ = 상세</span>}
     {!selected&&mode==="솔루션"&&<div className="rounded-lg bg-slate-100 p-1">{["파트너","제품"].map(k=><button key={k} className={"rounded-md px-2 py-1 text-xs font-bold "+(rankType===k?"bg-white text-blue-800 shadow-sm":"text-slate-600")} aria-pressed={rankType===k} onClick={()=>{by(k);clear()}}>{k}</button>)}</div>}
     {selected&&<button className="text-xs font-semibold text-blue-700" onClick={()=>partner("")}>전체 파트너</button>}
    </div>
    <div className="max-h-[62vh] overflow-y-auto">
     {entries.map(({id,count,value},i)=>{
       const name=rankType==="파트너"?title(id):id;
       return <div className="flex items-start gap-1" key={id}><button className="block min-w-0 flex-1 rounded-lg px-1.5 py-2.5 text-left hover:bg-slate-50" title={rankType==="파트너"?"클릭하면 이 파트너만 보기":""}
         onClick={()=>{if(rankType==="파트너")partner(id);else if(rankType==="제품"){choose(id===product?"":id);open("")}else {query(id==="미입력"?"":id);clear()}}}>
         <span className="flex items-start gap-2 text-base"><span className="w-5 shrink-0 text-slate-400">{i+1}</span>
          <span className="min-w-0 flex-1"><b className="block break-words">{name}</b>
            <span className="mt-1 flex justify-between text-sm tabular-nums text-slate-600"><span>{count}건</span><b>{fmt(value)}원</b></span>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-100"><span className={"block h-full rounded-full "+((value??0)<0?"bg-rose-500":i<3?"bg-blue-600":"bg-slate-400")} style={{width:Math.abs(value??0)/maximum*100+"%"}}/></span>
          </span>
         </span>
       </button>{rankType==="파트너"&&<Link aria-label={name+" 파트너 상세"} title="파트너 상세로 이동" className="mt-2 shrink-0 rounded-md p-1.5 text-blue-700 hover:bg-blue-50" href={"/dashboard/partners/"+id}><ArrowUpRight size={16}/></Link>}</div>;
     })}
    </div>
   </aside>}
  </div>
  <details className="text-sm leading-6 text-slate-600">
   <summary className="cursor-pointer font-semibold">매출액과 제품명은 어떻게 집계하나요?</summary>
   <p>매출일 기준 결재완료 금액입니다. 실제 수금이나 파트너 지급 여부는 확인되지 않습니다. 전체 매출에는 제품·상품·용역·유지보수가 포함됩니다.</p>
   <p>솔루션은 제품 금액만 합산합니다. 제품명은 사업 등록 정보로, 전표 품목은 확인되지 않습니다. 복수 등록 제품은 한 묶음으로 표시합니다.</p>
   <p>상단 금액은 선택한 기간·파트너·검색어 기준입니다. 연결 상태와 제품 필터는 아래 목록과 CSV에 적용합니다. 계약업체를 우선 사용하고 연결되지 않으면 거래처를 확인합니다.</p>
  </details>
 </main>;
}
