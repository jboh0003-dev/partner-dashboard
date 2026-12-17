"use client";
import {useState} from "react";
import Link from "next/link";
import {ArrowUpRight,ChevronDown,ChevronUp,TrendingUp,X} from "lucide-react";
import {calculate,categories,type Category,type Overview} from "./revenue-series";
import {MonthlyRevenueChart,won,delta} from "./monthly-revenue-chart";

export function RevenueOverview({data}:{data:Overview}){
 const [category,setCategory]=useState<Category>("전체 매출");
 const [partner,select]=useState(""),[future,include]=useState(false),[expanded,expand]=useState(false);
 const series=data.series[category];
 const {points,total,count,ranks,futureCount,future:later,current}=calculate(series,data.day,future,partner);
 const currentPoint=points[current-1];
 const names=new Map(data.names.map(d=>[d.id,d.name]));
 const year=data.day.slice(0,4), cutoff=data.day.replaceAll("-",".");
 const title=(id:string)=>names.get(id)||"기존 파트너";
 const mode=category==="전체 매출"?"all":category==="솔루션"?"solution":"maintenance";
 const link="/dashboard/revenue?business="+mode+(future?"":"&through="+data.day)+(partner&&names.has(partner)?"&partner="+encodeURIComponent(partner):"");
 const max=Math.max(1,...ranks.map(p=>Math.abs(p.amount)));
 const visible=expanded?ranks:ranks.slice(0,6);
 const lastDay=new Date(Date.UTC(Number(year),current,0)).getUTCDate();
 const partial=Number(data.day.slice(-2))<lastDay&&!future;
 const changed=currentPoint.change;
 const card="min-w-0 rounded-2xl border border-slate-200/80 bg-white shadow-card";
 return <section aria-label="파트너 매출 현황" className="mb-5 space-y-3 text-slate-950">
   <header className="flex flex-wrap items-center justify-between gap-2">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <h2 className="text-xl font-bold tracking-tight">{year}년 파트너 매출</h2>
      <span className="text-xs font-medium text-slate-500">CXMS 결재완료 · {data.collected} 수집</span>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {categories.filter(c=>data.series[c].available).map(c=><button key={c} aria-pressed={category===c}
          onClick={()=>{setCategory(c);select("");expand(false);include(false)}}
          className={"rounded-lg px-3 py-1.5 text-sm font-bold "+(category===c?"bg-slate-950 text-white":"text-slate-600 hover:bg-slate-100")}>{c}</button>)}
      </div>
      <Link prefetch={false} className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-sm font-bold text-blue-700 hover:bg-blue-50" href={link}>매출 상세<ArrowUpRight size={16}/></Link>
    </div>
   </header>
   <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(350px,1fr)]">
     <section className={card+" flex flex-col p-4 sm:p-5 2xl:p-6"}>
       <div className="flex flex-wrap items-center gap-2">
         <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-700"><TrendingUp size={17}/></span>
         <h3 className="text-sm font-bold text-slate-700">{future?"연간 등록 매출":"누적 매출"} · {partner?title(partner):"전체 파트너"}</h3>
         {partner&&<button onClick={()=>select("")} className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-1 text-xs font-bold text-blue-800">선택 해제<X size={13}/></button>}
         <span className="ml-auto text-xs font-medium text-slate-500">{future?year+"년 전체":cutoff+"까지"}</span>
       </div>
       <div className="mb-4 mt-2 grid gap-3 border-b border-slate-100 pb-4 min-[650px]:grid-cols-[1.2fr_1fr] md:grid-cols-1 lg:grid-cols-[1.2fr_1fr]">
         <div>
           <div className="break-words text-[clamp(1.5rem,2.35vw,2.5rem)] font-bold leading-tight tracking-[-0.045em] text-slate-950 tabular-nums">{total.toLocaleString("ko-KR")}<span className="ml-1 text-lg font-semibold">원</span></div>
           <div className="mt-1.5 text-sm font-medium text-slate-600">{!partner&&ranks.length+"개사 · "}매출 {count}건{series.absent>0&&" · 금액 미입력 "+series.absent+"건 제외"}</div>
         </div>
         <div className="flex flex-col justify-center gap-1 sm:border-l sm:border-slate-200 sm:pl-4 md:border-0 md:pl-0 lg:border-l lg:pl-4">
           <div className="flex flex-wrap items-baseline gap-x-2"><span className="text-sm font-semibold text-slate-600">{current}월{partial?" 현재":""}</span><strong className="text-lg tracking-tight tabular-nums">{won(currentPoint.amount)}</strong></div>
           <div className="flex flex-wrap gap-x-2 text-xs"><span className="text-slate-500">전월 전체 대비</span><b className={changed==null||changed===0?"text-slate-600":changed>0?"text-emerald-700":"text-rose-700"}>{delta(changed)}</b></div>
         </div>
       </div>
       <div className="flex-1">
        <MonthlyRevenueChart key={category+partner+future} points={points} current={current} partial={partial}/>
       </div>
       <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs font-medium text-slate-500">
        <span>매출일 기준 · 미연결 매출 포함</span>
        {futureCount>0&&<label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700">
         <input type="checkbox" className="h-3.5 w-3.5 accent-blue-600" checked={future} onChange={e=>{include(e.target.checked);select("");expand(false)}}/>
         이후 매출일 포함{!partner&&" · "+futureCount+"건 "+won(later)}
        </label>}
       </div>
     </section>
     <section className={card+" flex flex-col px-4 py-5 sm:px-5 2xl:px-6"}>
       <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold tracking-tight">파트너 매출 순위 <span className="ml-1 text-sm font-medium text-slate-500">{ranks.length}개사</span></h3>
        {ranks.length>6&&<button className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold text-blue-700 hover:bg-blue-50" onClick={()=>expand(!expanded)} aria-expanded={expanded}>{expanded?"상위 6개사":"전체 보기"}{expanded?<ChevronUp size={14}/>:<ChevronDown size={14}/>}</button>}
       </div>
       <p className="mt-1 text-xs text-slate-500">파트너를 선택하면 월별 매출이 바뀝니다.</p>
       {!ranks.length?<p className="my-auto py-8 text-center text-sm text-slate-500">해당 기간의 매출이 없습니다.</p>:
        <ol className={"mt-3 flex flex-1 flex-col "+(expanded?"max-h-[422px] overflow-y-auto":"")}>
         {visible.map(({id,amount,count},i)=>{
           const active=id===partner;
           return <li key={id} className="flex min-h-[60px] flex-1 items-center border-b border-slate-100 last:border-0">
            <button onClick={()=>select(active?"":id)} aria-pressed={active}
             className={"flex w-full items-start gap-2 rounded-lg px-1.5 py-2.5 text-left transition hover:bg-blue-50 "+(active?"bg-blue-50 ring-1 ring-inset ring-blue-200":"")}>
             <span className={"mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold "+(i===0?"bg-blue-600 text-white":i<3?"bg-blue-100 text-blue-800":"bg-slate-100 text-slate-600")}>{i+1}</span>
             <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2 text-sm">
               <b className="truncate" title={title(id)}>{title(id)}</b>
               <strong className="shrink-0 tracking-tight tabular-nums">{won(amount)}</strong>
              </span>
              <span className="mt-1 flex items-center gap-3">
               <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
                <span className={"block h-full rounded-full "+(amount<0?"bg-rose-400":i<3||active?"bg-blue-600":"bg-blue-300")} style={{width:Math.abs(amount)*100/max+"%"}}/>
               </span>
               <span className="text-xs font-medium tabular-nums text-slate-500">{count}건</span>
              </span>
             </span>
            </button>
           </li>;
         })}
        </ol>}
       {partner&&<div className="mt-2 flex items-center justify-between gap-3 border-t pt-3 text-xs font-bold text-blue-700">
        <button onClick={()=>select("")}>전체 그래프</button>
        <Link prefetch={false} className="inline-flex min-w-0 items-center gap-1" href={link}><span className="truncate">{title(partner)} 상세</span><ArrowUpRight size={14}/></Link>
       </div>}
     </section>
   </div>
 </section>;
}
