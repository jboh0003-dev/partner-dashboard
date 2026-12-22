"use client";
import Link from "next/link";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {kinds,type Entry} from "@/lib/cxms/decisions";
import {formatAmount as format} from "@/lib/cxms/amounts";
import {norm} from "@/lib/cxms/model";
import {saveRaw,type readRaw} from "./actions";
import {Setup} from "../pc-sync";

const field="rounded-lg border border-slate-200 bg-white p-2.5 text-sm";
type Data=NonNullable<Awaited<ReturnType<typeof readRaw>>>;
export function Raw({data}:{data:Data}){
 const [category,setCategory]=useState("전체 분류"),[q,search]=useState(""),[scope,filter]=useState("전체"),[year,period]=useState("전체"),[selected,select]=useState(""),[msg,notify]=useState(""),[limit,more]=useState(100);
 const router=useRouter();
 const names=new Map(data.partners.map(p=>[p.id,p.name]));
 const name=(id:string)=>id?names.get(id)||"기존 파트너":"미지정";
 const tests:Record<string,(e:Entry)=>boolean>={"전체":()=>true,"파트너 미지정":e=>!e.partner,"VRB 미연결":e=>e.vrb==="","수주 미연결":e=>!!e.partner&&!!e.reason,"미검토":e=>!e.changed,"확인 완료":e=>e.changed,"재확인":e=>e.stale||e.locked};
 const base=data.entries.filter(e=>(category==="전체 분류"||e.kind===category)&&(year==="전체"||e.date.startsWith(year))&&(!q||[e.name,e.ref,e.order,e.code,e.buyer,name(e.original),name(e.partner),e.note,e.kind].some(v=>norm(v).includes(norm(q)))));
 const rows=base.filter(tests[scope]).sort((a,b)=>b.date.localeCompare(a.date));
 const current=data.entries.find(e=>e.key===selected);
 const close=()=>select("");
 return <main className="space-y-4 pb-10 text-sm text-slate-900">
  <Link href="/dashboard/revenue" className="font-semibold text-blue-700">← 매출분석</Link>
  <header className="rounded-2xl bg-slate-950 p-6 text-white">
   <h1 className="text-xl font-bold">원본 매출 · 연결 관리</h1>
   <p className="mt-2 text-slate-300">CXMS 결재완료 매출을 회차별로 검토합니다. 정정값은 파트너커넥트 집계에만 적용됩니다.</p>
  </header>
  {!data.owner?<p>갱신을 승인한 관리자만 정정할 수 있습니다.</p>:data.partial&&<details className="rounded-xl border border-amber-200 bg-amber-50 p-3">
    <summary className="cursor-pointer font-semibold">현재 파트너 집계 건만 수집됨 · 집계 외 원본까지 갱신하기</summary><Setup open/>
  </details>}
  {msg&&<p role="status" className="font-semibold text-blue-800">{msg}</p>}
  <section className="overflow-hidden rounded-2xl border bg-white">
   <div className="flex flex-wrap gap-2 p-4">
    <select aria-label="매출 연도" className={field} value={year} onChange={e=>period(e.target.value)}><option value="전체">전체 연도</option>{[...new Set(data.entries.map(e=>e.date.slice(0,4)).filter(Boolean))].sort().reverse().map(y=><option key={y}>{y}</option>)}</select>
    <select aria-label="검토 분류" className={field} value={category} onChange={e=>setCategory(e.target.value)}>{["전체 분류",...kinds].map(k=><option key={k}>{k}</option>)}</select>
    <input className={field+" min-w-52 flex-1"} type="search" placeholder="파트너 · 매출처 · 사업명 · 코드 · 메모 검색" value={q} onChange={e=>search(e.target.value)}/>
    <span className="self-center px-2 font-bold">{rows.length}건 · {format(rows.reduce((v,e)=>v+(e.amount??0),0))}원</span>
   </div>
   <div className="flex flex-wrap gap-2 px-4 pb-4">{Object.keys(tests).map(k=><button key={k} onClick={()=>filter(k)} className={"rounded-lg px-3 py-2 font-bold "+(scope===k?"bg-blue-600 text-white":"bg-slate-100")}>{k} {base.filter(tests[k]).length}</button>)}</div>
   <div className="max-h-[65vh] overflow-auto">
    <table className="w-full min-w-[1000px] text-left"><thead className="sticky top-0 bg-slate-100"><tr>{["매출일 / 회차","사업명 / 코드","매출처","기존 연결 → 현재","매출 분류","매출액 (원)","검토"].map(k=><th key={k} className="p-3">{k}</th>)}</tr></thead>
    <tbody>{rows.slice(0,limit).map((e,i)=><tr key={e.key+i} className="border-t hover:bg-blue-50">
     <td className="whitespace-nowrap p-3">{e.date}<small className="block text-slate-500">{e.ref}</small></td>
     <td className="max-w-xs p-3 font-semibold">{e.name||"사업명 미입력"}<small className="block text-slate-500">{e.code} {e.order}</small>{e.link&&<small className="block text-blue-700">→ {data.targets.find(t=>t.key===e.link)?.label}</small>}</td>
     <td className="max-w-40 p-3">{e.buyer||"—"}</td>
     <td className="p-3">{e.original!==e.partner&&<small className="block text-slate-500">{name(e.original)} →</small>}<b>{name(e.partner)}</b>{e.vrb===""&&<small className="block text-amber-800">VRB 미연결</small>}{e.reason&&<small className="block text-amber-800">{e.reason}{e.partner?" 미연결":""}</small>}</td>
     <td className="p-3">{e.kind===kinds[0]?[e.product?"제품":"",e.goods?"상품":"",e.service?"용역":"",e.maintenance?"유지보수":""].filter(Boolean).join(" · ")||"미분류":e.kind}</td>
     <td className="p-3 text-right font-bold tabular-nums">{format(e.amount)}</td>
     <td className="p-3"><button className="whitespace-nowrap rounded-lg bg-blue-50 px-3 py-2 font-semibold text-blue-800 disabled:text-slate-500" disabled={!data.owner||e.locked} onClick={()=>{notify("");select(e.key)}}>{e.locked?"코드 확인":e.stale?"재확인":e.changed?"완료 · 수정":"검토하기"}</button></td>
    </tr>)}</tbody></table>
    {!rows.length&&<p className="p-8 text-center">해당하는 매출이 없습니다.</p>}
    {rows.length>limit&&<button className="w-full p-4 text-blue-700" onClick={()=>more(limit+100)}>다음 100건 보기</button>}
   </div>
  </section>
  {current&&<Editor key={current.key} entry={current} data={data} close={close} done={()=>{close();notify("저장했습니다. 대시보드와 매출분석에 반영됩니다.");router.refresh()}}/>}
 </main>;
}
function Editor({entry:e,data,close,done}:{entry:Entry;data:Data;close:()=>void;done:()=>void}){
 const [partner,pick]=useState(e.partner),[link,connect]=useState(e.link),[kind,choose]=useState(e.kind),[note,write]=useState(e.note),[busy,set]=useState(false),[error,warn]=useState("");
 async function save(reset:boolean){
   if(reset&&!window.confirm("이 매출의 연결과 분류를 원본으로 되돌릴까요?"))return;
   set(true);
   try{if(await saveRaw(data.version,e.key,e.revision,partner,kind,note,reset,link)){done();return}}catch{}
   set(false);warn("저장되지 않았습니다. 새로고침 후 최신 자료와 권한을 확인하세요.");
 }
 return <div className="fixed inset-0 z-[100] flex justify-end bg-slate-950/40">
  <section role="dialog" aria-modal="true" aria-label="매출 검토" className="w-full max-w-lg space-y-5 overflow-auto bg-white p-6 shadow-xl">
   <div className="flex justify-between"><b className="text-lg">매출 검토</b><button disabled={busy} onClick={close}>닫기 ×</button></div>
   <h2 className="text-base font-bold">{e.name||e.code}</h2>
   <div className="space-y-2 rounded-xl bg-slate-50 p-4">
    <p>{e.date} · {e.ref}</p><p>{e.code} · {e.order||"수주 코드 없음"} · 매출처 {e.buyer||"미확인"}</p>
    <p>기존 연결　{data.partners.find(p=>p.id===e.original)?.name||"미지정"}</p>
    <b className="block text-xl">{format(e.amount)}원</b>
    <p>제품 {format(e.product)}　상품 {format(e.goods)}　용역 {format(e.service)}　유지보수 {format(e.maintenance)}</p>
   </div>
   {e.stale&&<p className="text-amber-800">원본 금액 또는 파트너 상태가 바뀌어 이전 정정을 보류했습니다.</p>}
   <label className="block font-bold">실적 연결 파트너<select autoFocus className={field+" mt-2 w-full"} value={partner} onChange={v=>{pick(v.target.value);connect("")}}><option value="">미지정 · 파트너 실적에서 제외</option>{data.partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   {partner&&<label className="block font-bold">연결할 사업 · 수주<select className={field+" mt-2 w-full"} value={link} onChange={v=>connect(v.target.value)}>
     <option value="">원본 코드 유지</option>{data.targets.filter(t=>t.partner===partner).map(t=><option key={t.key} value={t.key}>{t.label}</option>)}
   </select></label>}
   <div><b>매출 분류</b><div className="my-2 flex flex-wrap gap-2">{kinds.map(k=><button className={field+(kind===k?" !border-blue-600 !bg-blue-50 font-bold text-blue-900":"")} key={k} onClick={()=>choose(k)}>{k}</button>)}</div>
   <p className="text-xs text-slate-600">분류를 변경하면 이 회차 전액에 적용됩니다. 혼합 매출은 원본 유지를 선택하세요.</p></div>
   <label className="block font-semibold">확인 메모<textarea maxLength={500} className={field+" mt-2 w-full font-normal"} placeholder="영업 담당자 또는 파트너 확인 내용" rows={3} value={note} onChange={v=>write(v.target.value)}/></label>
   {error&&<p role="alert">{error}</p>}
   <div className="flex gap-3">{(e.changed||e.stale)&&<button disabled={busy} className={field} onClick={()=>save(true)}>원본 복원</button>}
   <button disabled={busy} onClick={()=>save(false)} className="flex-1 rounded-lg bg-blue-600 p-3 font-bold text-white">{busy?"저장 중…":"확인 완료 · 집계 반영"}</button></div>
  </section>
 </div>;
}
