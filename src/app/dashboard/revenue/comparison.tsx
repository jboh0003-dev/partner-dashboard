import {useState} from "react";
import {type compareDeals,sumAmounts} from "./model";

type Deals=ReturnType<typeof compareDeals>;
const fmt=(n:number|null)=>n===null?"—":n.toLocaleString("ko-KR",{maximumFractionDigits:3});
export function Comparison({deals,names,select,year}:{deals:Deals;names:Map<string,string>;select:(s:string)=>void;year:string}){
 const [open,toggle]=useState("");
 const groups=new Map<string,Deals>();
 for(const d of deals){
  const a=groups.get(d.id)??[];a.push(d);groups.set(d.id,a);
 }
 const summary=[...groups].map(([id,a])=>{
  const orders=a.flatMap(d=>d.orders),sales=a.flatMap(d=>d.sales);
  return {id,orders,sales,booked:sumAmounts(orders),realized:sumAmounts(sales)};
 }).sort((a,b)=>(b.realized??-Infinity)-(a.realized??-Infinity));
 return <section className="rounded-2xl border bg-white p-5 shadow-sm">
 <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-bold">수주 · 매출 비교</h2>
 <span className="text-sm text-slate-500">{year} · 결재완료 기준 · CXMS 원본 단위</span></div>
 <p className="my-2 text-xs leading-5 text-slate-500">수주일과 매출일 기준으로 각각 집계합니다. 사업명을 누르면 매출 회차별 금액이 표시됩니다. — 표시는 해당 기간에 내역이 없거나 금액이 누락된 경우입니다.</p>
 {!deals.length?<p className="py-6 text-center">조건에 맞는 수주·매출이 없습니다.</p>:<>
 {summary.length>1&&<div className="my-4 max-h-64 overflow-auto rounded-xl border">
 <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
 <thead className="sticky top-0 bg-slate-900 text-white"><tr>{["파트너","수주 건수","수주액","매출 건수","매출액"].map(h=><th className="p-3 first:text-left" key={h}>{h}</th>)}</tr></thead>
 <tbody>{summary.map(g=><tr key={g.id} className="border-b hover:bg-slate-50">
 <td className="p-3 text-left"><button className="font-bold underline underline-offset-4" onClick={()=>select(g.id)}>{names.get(g.id)}</button></td>
 <td className="p-3">{g.orders.length}</td><td className="p-3">{fmt(g.booked)}</td><td className="p-3">{g.sales.length}</td><td className="p-3 font-bold">{fmt(g.realized)}</td></tr>)}</tbody></table></div>}
 <div className="mb-2 mt-5 font-semibold">사업별 수주 내역 · {deals.length}건</div>
 <div className="max-h-[30rem] overflow-auto rounded-xl border text-sm tabular-nums">
 <div className="min-w-[740px]">
 <div className="sticky top-0 grid grid-cols-[2fr_1fr_1fr_1fr_1fr] bg-slate-100 p-3 text-right font-semibold"><span className="text-left">사업명 / 파트너</span><span>수주일</span><span>수주액</span><span>매출 건수</span><span>매출액</span></div>
 {deals.map(d=>{
 const key=JSON.stringify([d.id,d.code,d.order.order]);
 return <div key={key} className="border-t">
 <button aria-expanded={open===key} onClick={()=>toggle(open===key?"":key)} className="grid w-full grid-cols-[2fr_1fr_1fr_1fr_1fr] items-center p-3 text-right hover:bg-slate-50">
 <span className="text-left font-semibold">{open===key?"− ":"+ "}{d.name||d.code}<small className="block text-slate-500">{names.get(d.id)} · {d.code} / {d.order.ref}</small></span>
 <span>{d.order.date}</span><span>{fmt(d.booked)}</span><span>{d.sales.length}</span><b>{fmt(d.realized)}</b></button>
 {open===key&&<div className="bg-slate-50 p-4">
 <p className="mb-2">{d.client} · 수주 확도 / 상태 {d.stage} · 수주 제품액 {fmt(d.order.product??null)}</p>
 {d.sales.length===0?"해당 기간에 연결된 결재완료 매출이 없습니다.":d.sales.map(s=><div className="flex justify-between border-t py-2" key={s.ref}><span>{s.date} · {s.ref}</span><span>제품 {fmt(s.product??null)}</span><b>매출 {fmt(s.amount)}</b></div>)}</div>}
 </div>})}</div></div></>}</section>
}
