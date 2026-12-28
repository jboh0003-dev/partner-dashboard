"use client";
import {useState} from "react";
import {Download} from "lucide-react";
export function ExportButton({version,keys,year,mode,label="내보내기"}:{version:string;keys:string[];year:string;mode?:string;label?:string}){
 const [open,setOpen]=useState(false),[scope,setScope]=useState("current"),[format,setFormat]=useState("xlsx"),[busy,lock]=useState(false),[error,setError]=useState("");
 async function download(){
  lock(true);setError("");
  try{
   const r=await fetch("/api/partner-revenue/export",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({version,scope,format,year,mode,keys:scope==="current"?keys:[]})});
   if(!r.ok){setError(await r.text());return}
   const u=URL.createObjectURL(await r.blob()),a=document.createElement("a");
   a.href=u;a.download="Partner_Connect_"+(scope==="current"?"현재조건":scope==="year"?year:"전체기간")+"."+format;a.click();setTimeout(()=>URL.revokeObjectURL(u),5000);setOpen(false);
  }catch{setError("다운로드에 실패했습니다. 다시 시도해 주세요.")}
  finally{lock(false)}
 }
 return <div className="relative">
  <button onClick={()=>setOpen(v=>!v)} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"><Download size={16}/>{label}</button>
  {open&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" role="dialog" aria-modal="true" aria-label="실적 다운로드">
   <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 text-slate-900 shadow-xl">
    <div className="flex justify-between"><h2 className="text-xl font-bold">실적 다운로드</h2><button disabled={busy} onClick={()=>setOpen(false)}>닫기</button></div>
    <div className="space-y-2 text-sm">{[["current","현재 화면 조건 · "+keys.length+"행"],...(/^20\d\d$/.test(year)?[["year",year+"년 전체 파트너"]]:[]),["all","전체 기간 · 전체 파트너"]].map(([v,t])=><label key={v} className="flex cursor-pointer items-center gap-2 rounded-lg border p-3"><input type="radio" name="scope" checked={scope===v} onChange={()=>setScope(v)}/>{t}</label>)}</div>
    <label className="block text-sm font-semibold">파일 형식<select className="mt-1 w-full rounded-lg border p-2" value={format} onChange={e=>setFormat(e.target.value)}><option value="xlsx">Excel (.xlsx) · 자동 필터 / 분리 시트</option><option value="csv">CSV · 한 시트용 전체 열</option></select></label>
    <p className="text-xs leading-5 text-slate-600">현재 조건은 선택된 행만 받습니다. 연도·전체 기간은 인벤토리, 수주, 매출과 열람 가능한 집계 외 자료를 포함합니다.</p>
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    <button className="w-full rounded-lg bg-slate-900 px-4 py-3 font-bold text-white disabled:opacity-50" disabled={busy||scope==="current"&&!keys.length} onClick={download}>{busy?"파일 생성 중…":"다운로드"}</button>
   </div>
  </div>}
 </div>;
}
