"use client";
import {useId,useState} from "react";
import Link from "next/link";
import type {Point} from "./revenue-series";

export const won=(n:number)=>n.toLocaleString("ko-KR",{maximumFractionDigits:2})+"원";
export function shortAmount(value:number){
 const n=Math.abs(value);
 if(n>=1e8)return Number((value/1e8).toFixed(2))+"억";
 if(n>=1e4)return Number((value/1e4).toFixed(n>=1e6?0:1))+"만";
 return value.toLocaleString("ko-KR");
}
export function axis(values:number[]){
 const upper=Math.max(0,...values),lower=Math.min(0,...values);
 const raw=(upper-lower||40000)/4;
 const unit=10**Math.floor(Math.log10(raw));
 const step=([1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*unit>=raw)??10)*unit;
 const low=Math.floor(lower/step)*step;
 const high=Math.max(low+step,Math.ceil(upper/step)*step);
 const ticks=Array.from({length:Math.round((high-low)/step)+1},(_,i)=>high-step*i);
 const divisor=step>=10000000?1e8:step>=1000?1e4:1;
 return {ticks,y:(v:number)=>(high-v)/(high-low)*100,label:(v:number)=>v===0?"0":Number((v/divisor).toFixed(3))+(divisor===1e8?"억":divisor===1e4?"만":"원")};
}
type Props={points:Point[];current:number;partial:boolean;href:string;year:string};
export function MonthlyRevenueChart({points,current,partial,href,year}:Props){
 const id=useId();
 const [hover,show]=useState<number|null>(null);
 const selected=hover===null?null:points[hover];
 const values=points.map(p=>p.amount);
 const {ticks,y,label}=axis(values);
 const zero=y(0);
 const peak=Math.max(0,...values);
 return <div className="min-w-0">
   <div className="flex flex-wrap items-center justify-between gap-2">
     <h3 className="text-sm font-bold text-slate-800">월별 매출</h3>
     <span className="text-xs font-medium text-slate-500">월을 선택하면 사업별 내역이 열립니다.</span>
   </div>
   <div className="overflow-x-auto">
    <div className="relative mb-9 ml-10 mr-1 mt-9 h-[200px] min-w-[490px] sm:h-[228px] 2xl:h-[258px]"
       style={{containerType:"inline-size"}} onMouseLeave={()=>show(null)} onKeyDown={e=>{if(e.key==="Escape")show(null)}}>
     {ticks.map(t=><div key={t} className={"pointer-events-none absolute inset-x-0 border-t "+(t===0?"border-slate-300":"border-dashed border-slate-200")} style={{top:y(t)+"%"}}>
       <span className="absolute right-full mr-2 -translate-y-1/2 whitespace-nowrap text-[11px] font-medium tabular-nums text-slate-500">{label(t)}</span>
     </div>)}
     {Array.from({length:12},(_,i)=>{
       const p=points[i], hot=i===hover, month=i+1;
       const value=p?.amount??0;
       const name=p?month+"월 매출 "+won(value)+", "+p.count+"건":"";
       const height=Math.abs(y(value)-zero);
       const top=Math.min(zero,y(value));
       const amountHint=value!==0?shortAmount(value):"0";
       const events={onMouseEnter:()=>show(i),onFocus:()=>show(i),onBlur:()=>show(null)};
       const contents=<>
         {hot&&<span className="absolute inset-0 rounded-lg bg-blue-500/5"/>}
         {value!==0&&<span className={"absolute left-1/2 w-[55%] max-w-[56px] -translate-x-1/2 "+(value<0?"rounded-b bg-rose-500":"rounded-t bg-blue-600")+(hover!==null&&!hot?" opacity-60":"")}
          style={{height:"max(3px, "+height+"%)",...(value>=0?{bottom:(100-zero)+"%"}:{top:zero+"%"})}}/>}
         {p&&<span className={"absolute left-1/2 -translate-x-1/2 whitespace-nowrap tabular-nums "+(hot||value===peak&&value>0?"font-bold text-blue-800":value===0?"text-slate-400":"font-semibold text-slate-700")}
           style={{fontSize:"clamp(10px,1.6cqw,13px)",top:"calc("+top+"% - 23px)"}}>{amountHint}</span>}
         <span className={"absolute inset-x-0 top-full mt-2.5 text-center text-xs "+(hot||month===current?"font-bold text-blue-700":p?"text-slate-600":"text-slate-300")}>{month}월</span>
       </>;
       const base="absolute inset-y-0 w-1/12 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500";
       const style={left:(i*100/12)+"%"};
       return p?.count?<Link key={i} {...events} href={href+"&month="+year+"-"+String(month).padStart(2,"0")} prefetch={false}
         className={base+" cursor-pointer"} style={style} aria-label={name+" 사업별 내역 보기"} aria-describedby={hot?id:undefined}>{contents}</Link>:
        <div key={i} {...(p?events:{})} className={base} style={style} tabIndex={p?0:undefined} aria-label={name||undefined}>{contents}</div>;
     })}
     {selected&&hover!==null&&<div id={id} role="tooltip" className="pointer-events-none absolute z-20 rounded-xl bg-slate-950 px-4 py-3 text-sm text-white shadow-xl"
      style={{width:220,left:"clamp(0px, calc("+((hover+.5)*100/12)+"% - 110px), 100% - 220px)",...(y(selected.amount)<50?{bottom:10}:{top:10})}}>
       <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
         <strong>{selected.month}월 매출{partial&&selected.month===current?" · 집계 중":""}</strong><span>{selected.count}건</span>
       </div>
       <strong className="mt-1 block text-base tabular-nums">{won(selected.amount)}</strong>
     </div>}
    </div>
   </div>
 </div>;
}
