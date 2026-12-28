"use client";
import {useState} from "react";
import {loadCandidateDetail} from "./actions";
import {formatWon as won} from "@/lib/cxms/amounts";
type Result=Awaited<ReturnType<typeof loadCandidateDetail>>;
function Fields({items}:{items:[string,string|number|null|undefined][]}){
 return <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">{items.map(([k,v])=><div key={k}><dt className="text-sm font-semibold text-slate-500">{k}</dt><dd className="break-words whitespace-pre-wrap font-semibold">{v==null||v===""?"미확인":v}</dd></div>)}</dl>;
}
export function CandidateDetail({vrbNo,cxmsCode}:{vrbNo:string;cxmsCode:string}){
 const [open,setOpen]=useState(false),[data,setData]=useState<Result|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 async function load(){
  setBusy(true);setError(false);
  try{setData(await loadCandidateDetail(vrbNo,cxmsCode))}
  catch{setError(true)}
  finally{setBusy(false)}
 }
 function toggle(){setOpen(!open);if(!open&&!data&&!busy)void load()}
 return <div className="mt-3 border-t border-slate-200 pt-2">
  <button type="button" onClick={toggle} aria-expanded={open} className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 font-bold text-blue-800">{open?"▾ 상세 비교 닫기":"▸ VRB / CXMS 상세 비교"}</button>
  {open&&<div className="mt-3 space-y-3">
   {busy&&<p role="status">원본 상세 조회 중…</p>}
   {error&&<div role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">상세를 열지 못했습니다. 새로고침 또는 다시 조회하세요. <button className="underline font-bold" onClick={()=>void load()}>다시 조회</button></div>}
   {data&&<><p className="rounded-lg border border-amber-300 bg-amber-50 p-3 font-semibold text-amber-900">프로젝트 코드가 서로 다릅니다. 관련 견적, 계약명, 담당자, 사업 유형과 수주·매출 근거를 비교하세요.</p>
   <div className="grid gap-3 xl:grid-cols-2">
    <section className="min-w-0 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
     <h3 className="text-lg font-bold">VRB 원본 상세</h3>
     <p className="mb-3 text-sm text-slate-600">{data.vrb.source||"저장 목록"}</p>
     <Fields items={[["VRB 번호",data.vrb.no],["프로젝트 코드",data.vrb.code],["사업명",data.vrb.name],["고객사",data.vrb.client],["사업 유형",data.vrb.type],["사업 진행",data.vrb.biz],["비용 진행",data.vrb.cost]]}/>
     {data.vrb.notice&&<p className="my-3 rounded-lg bg-amber-100 p-3 text-amber-900">{data.vrb.notice} <button disabled={busy} onClick={()=>void load()} className="underline font-bold">다시 조회</button></p>}
     <h4 className="mt-4 font-bold">사업·비용 검토 / 관련 견적</h4>
     {data.vrb.meetings.length?data.vrb.meetings.map((m,i)=><div key={i} className="mt-2 rounded-lg border bg-white p-3"><Fields items={[["검토 구분",m.kind],["VRB 일자",m.date],["회의 상태",m.status],["진행 상태",m.progress]]}/><p className="mt-2 text-sm font-semibold text-slate-600">관련 견적 사업명</p>{m.estimates.length?<ul className="list-disc pl-5">{m.estimates.map((s,j)=><li key={j}>{s}</li>)}</ul>:<p>원본에서 미확인</p>}</div>):<p className="text-slate-600">세부 검토 정보 미확인</p>}
     <h4 className="mt-4 font-bold">VRB 담당자</h4>
     {data.vrb.people.length?<ul className="mt-2 divide-y rounded-lg border bg-white px-3">{data.vrb.people.map((p,i)=><li key={i} className="py-2">{[p.role,p.dept,p.name].filter(Boolean).join(" · ")}</li>)}</ul>:<p className="text-slate-600">원본에서 미확인</p>}
    </section>
    <section className="min-w-0 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
     <h3 className="text-lg font-bold">CXMS 원본 상세</h3>
     <p className="mb-3 text-sm text-slate-600">저장본 기준 · {new Date(data.cxms.savedAt).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})}</p>
     <Fields items={[["프로젝트 코드",data.cxms.code],["사업명",data.cxms.name],["고객사",data.cxms.client],["파트너",data.cxms.names.join(", ")],["예상 제품액",won(data.cxms.expected)],["결재완료 매출 누계",won(data.cxms.sales)]]}/>
     {!data.cxms.owner&&<p className="mt-3 rounded-lg bg-amber-100 p-2 text-sm">품의 본문 및 담당자 상세는 원본 업로더 계정에서만 볼 수 있습니다.</p>}
     <h4 className="mt-4 font-bold">인벤토리</h4>
     {data.cxms.inventory.length?data.cxms.inventory.map((r,i)=><div key={i} className="mt-2 rounded-lg border bg-white p-3"><Fields items={[["계약업체",r.partner],["사업 유형",r.type],["확도·상태",r.stage],["예상 수주",r.date],["제품",r.products.join(", ")],["영업 담당",[r.detail?.team,r.detail?.owner].filter(Boolean).join(" · ")]]}/></div>):<p>등록 정보 없음</p>}
     <h4 className="mt-4 font-bold">결재완료 수주 · {data.cxms.orderCount}건</h4>
     {data.cxms.orders.length?data.cxms.orders.map((r,i)=><div key={i} className="mt-2 rounded-lg border bg-white p-3">
      <b>{r.ref}</b><Fields items={[["수주일",r.date],["수주 금액",won(r.amount)],["사업 유형",r.type],["수주 거래처",r.detail?.orderClient],["수주 주체",r.detail?.entity],["영업대표",[r.detail?.organization,r.detail?.salesperson].filter(Boolean).join(" · ")],["계약명",r.detail?.contract],["계약일",r.detail?.signed],["계약 기간",[r.detail?.start,r.detail?.end].filter(Boolean).join(" ~ ")],["품의 제목",r.detail?.title]]}/>
      {r.detail?.body&&<details className="mt-2"><summary className="cursor-pointer font-bold text-blue-700">품의 본문</summary><p className="max-h-80 overflow-auto whitespace-pre-wrap break-words border-t pt-2">{r.detail.body}</p></details>}
     </div>):<p>집계된 결재완료 수주 없음</p>}
     {data.cxms.orderCount>50&&<p>최근 저장 순서 50건만 표시됩니다.</p>}
     <h4 className="mt-4 font-bold">집계 매출 · {data.cxms.saleCount}건</h4>
     {data.cxms.saleRows.length?<div className="mt-2 max-h-80 overflow-auto rounded-lg border bg-white"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-100"><tr>{["매출 품의","매출처","매출일","금액"].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{data.cxms.saleRows.map((r,i)=><tr key={i} className="border-t"><td className="p-2">{r.ref}</td><td className="p-2">{r.buyer||"미확인"}</td><td className="p-2">{r.date}</td><td className="p-2 text-right tabular-nums">{won(r.amount)}</td></tr>)}</tbody></table></div>:<p>집계된 결재완료 매출 없음</p>}
     {data.cxms.saleCount>50&&<p>저장 순서 50건만 표시됩니다.</p>}
    </section>
   </div></>}
  </div>}
 </div>
}
