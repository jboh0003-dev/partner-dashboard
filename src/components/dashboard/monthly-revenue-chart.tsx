"use client";
import {useId,useState} from "react";
import type {Point} from "./revenue-series";

export const won=(n:number)=>n.toLocaleString("ko-KR",{maximumFractionDigits:2})+"원";
export const delta=(n:number|null)=>n===null?"비교 자료 없음":(n>0?"+":"")+won(n);
type ChartMode="누적"|"월별"|"증감";
const modes:ChartMode[]=["누적","월별","증감"];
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
const x=(i:number)=>(i+0.5)*100/12;
export function MonthlyRevenueChart({points,current,partial}:{points:Point[];current:number;partial:boolean}){
 const id=useId().replace(/[^a-zA-Z0-9]/g,"");
 const [mode,setMode]=useState<ChartMode>("누적");
 const [hover,show]=useState<number|null>(null),[pinned,pin]=useState<number|null>(null);
 const active=hover??pinned, selected=active==null?null:points[active];
 const line=mode==="누적";
 const values=points.map(p=>line?p.total:mode==="월별"?p.amount:p.change??0);
 const {ticks,y,label}=axis(values);
 const path=values.map((v,i)=>(i?"L":"M")+x(i)+" "+y(v)).join(" ");
 const last=values.length-1;
 const zero=y(0);
 const peak=values.reduce((a,b,i)=>Math.abs(b)>Math.abs(values[a])?i:a,0);
 function reset(){pin(null);show(null)}
 return <div className="min-w-0">
   <div className="flex flex-wrap items-center justify-between gap-2">
     <h3 className="text-sm font-bold text-slate-800">{line?"월별 누적 매출":mode==="월별"?"월별 매출":"전월 대비 증감액"}</h3>
     <div className="inline-flex rounded-lg bg-slate-100 p-1" aria-label="그래프 표시 방식">
       {modes.map(m=><button className={"rounded-md px-3 py-1.5 text-xs font-bold transition "+(mode===m?"bg-white text-blue-700 shadow-sm":"text-slate-600 hover:text-slate-900")} aria-pressed={mode===m} key={m} onClick={()=>{setMode(m);reset()}}>{m}</button>)}
     </div>
   </div>
   <div className="relative mb-8 ml-10 mt-5 h-[200px] sm:h-[228px] 2xl:h-[258px]" onMouseLeave={()=>show(null)} onKeyDown={e=>{if(e.key==="Escape")reset()}}>
    {ticks.map(t=><div key={t} className={"pointer-events-none absolute inset-x-0 border-t "+(t===0?"border-slate-300":"border-dashed border-slate-200")} style={{top:y(t)+"%"}}>
      <span className="absolute right-full mr-2 -translate-y-1/2 whitespace-nowrap text-[11px] font-medium tabular-nums text-slate-500">{label(t)}</span>
    </div>)}
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
      <defs><linearGradient id={"fill"+id} x1="0" y1="0" x2="0" y2="1">
       <stop offset="0%" stopColor="#2563eb" stopOpacity=".24"/><stop offset="100%" stopColor="#60a5fa" stopOpacity=".025"/>
      </linearGradient></defs>
      {line?<><path d={path+" L"+x(last)+" "+zero+" L"+x(0)+" "+zero+" Z"} fill={"url(#fill"+id+")"}/>
        <path d={path} stroke="#2563eb" strokeWidth="3" fill="none" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round"/></>:
        values.map((v,i)=><rect key={i} x={x(i)-2.35} y={Math.min(zero,y(v))} width="4.7" height={Math.abs(y(v)-zero)} rx=".7" ry="1.4"
           fill={v<0?"#ed775d":"#2563eb"} opacity={active===null||i===active?1:.48}/>)}
    </svg>
    {Array.from({length:12},(_,i)=>{
      const p=points[i], hot=i===active;
      const name=p?p.month+"월 매출 "+won(p.amount)+", 전월 대비 "+delta(p.change)+", 누적 "+won(p.total):"";
      return <div className="absolute inset-y-0" style={{left:(i*100/12)+"%",width:(100/12)+"%"}} key={i}>
        <span className={"absolute top-full mt-2.5 block w-full whitespace-nowrap text-center text-[10px] sm:text-xs "+(hot||i===current-1?"font-bold text-blue-700":p?"text-slate-500":"text-slate-300")}>{i+1}월</span>
        {p&&<button aria-label={name} aria-pressed={pinned===i} aria-describedby={hot?"tip"+id:undefined}
         onMouseEnter={()=>show(i)} onFocus={()=>show(i)} onBlur={()=>{show(null);pin(null)}}
         onClick={()=>{if(pinned===i)reset();else{pin(i);show(i)}}}
         className="absolute inset-0 h-full w-full cursor-crosshair rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500">
          {hot&&<span className="absolute inset-y-0 left-1/2 border-l border-dashed border-blue-400"/>}
          {line&&<span className={"absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 "+(hot||i===last?"h-3 w-3 border-white bg-blue-600 ring-4 ring-blue-500/20":"h-2 w-2 border-blue-600 bg-white")} style={{top:y(values[i])+"%"}}/>}
          {!line&&!selected&&i===peak&&values[i]!==0&&<span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-bold text-slate-700" style={{top:"calc("+Math.min(y(values[i]),zero)+"% - 20px)"}}>{label(values[i])}</span>}
        </button>}
      </div>;
    })}
    {selected&&active!=null&&<div id={"tip"+id} role="tooltip" className="pointer-events-none absolute z-20 space-y-2 rounded-xl bg-slate-950 px-4 py-3 text-xs text-white shadow-xl"
     style={{width:"min(248px, 100%)",left:"clamp(0px, calc("+x(active)+"% - 124px), max(0px, 100% - 248px))",...(y(values[active])<50?{bottom:5}:{top:5})}}>
      <div className="flex items-center justify-between gap-2 border-b border-white/20 pb-2">
        <strong className="text-sm">{selected.month}월 {partial&&selected.month===current?"집계 중":""}</strong><span className="text-slate-300">{selected.count}건</span>
      </div>
      {[["월 매출",won(selected.amount)],["전월 대비",delta(selected.change)],["누적 매출",won(selected.total)]].map(([k,v])=><div className="flex justify-between gap-1" key={k}><span className="text-slate-300">{k}</span><strong className="tabular-nums">{v}</strong></div>)}
    </div>}
   </div>
 </div>;
}
