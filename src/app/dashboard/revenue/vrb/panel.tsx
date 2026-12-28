"use client";
import {useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import type {Row,Config} from "./gateway";
import {sync,decideVrb} from "./actions";
import {CandidateDetail} from "./candidate-detail";
import type {Candidate,VrbLinks} from "./candidates";
import {formatWon as won} from "@/lib/cxms/amounts";
const btn="rounded-lg border px-4 py-2.5 text-base font-bold disabled:opacity-50";
import {LinkBadge,cleanPartnerName} from "../linkage";
import {ChevronDown,ChevronRight} from "lucide-react";
type Group={code:string;name:string;client:string;names:string[];expected:number|null;sales:number|null};
export function Panel({rows,fields,time,groups,connected,diagnostic,attempted,links,candidates}:{connected:boolean;diagnostic:string;attempted:string;rows:Row[];fields:string[];time:string;groups:Group[];links:VrbLinks;candidates:Candidate[]}){
 const [busy,set]=useState(false),[msg,tell]=useState(""),[q,search]=useState(""),[scope,filter]=useState("전체"),[settings,show]=useState(false),[limit,more]=useState(100),[openKey,toggle]=useState("");
 const router=useRouter();
 async function run(c?:Config|"clear"){
 set(true);tell("처리 중입니다…");
 try{const result=await sync(c);tell(result);if(result.startsWith("목록 ")||result.startsWith("인증키 저장 완료")||result.startsWith("연결과"))show(false);router.refresh()}
 catch{tell("서버 응답이 지연되거나 연결이 끊겼습니다. 최근 시도 기록을 확인하세요.");router.refresh()}
 finally{set(false)}
 }
 const index=new Map(groups.map(g=>[g.code,g]));
 const effective=(r:Row)=>links.approved[r.no]||r.code;
 const matched=rows.filter(r=>index.has(effective(r))).length;
 const filtered=rows.filter(r=>(scope==="전체"||(scope==="연결")===index.has(effective(r)))&&[r.no,r.name,r.code,effective(r),r.client,...index.get(effective(r))?.names||[]].join(" ").toLowerCase().includes(q.trim().toLowerCase()));
 async function decide(c:Candidate,approve:boolean){
  set(true);tell("처리 중입니다…");
  try{tell(await decideVrb(c.vrbNo,c.cxmsCode,approve));router.refresh()}
  catch{tell("처리하지 못했습니다. 새로고침 후 다시 확인하세요.")}
  finally{set(false)}
 }
 return <main className="space-y-4 pb-10 text-base leading-7">
 <Link className="font-bold text-blue-700" href="/dashboard/revenue">← 매출분석</Link>
 <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-950 p-6 text-white">
 <div><h1 className="text-2xl font-bold">VRB 사업 검토</h1><p className="mt-2 text-slate-300">{time?"최근 갱신 "+new Date(time).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"}):"저장된 VRB 목록 없음"}</p></div>
 {connected&&<div className="flex gap-2"><button className={btn} onClick={()=>show(!settings)}>연결 설정</button><button className={btn+" border-blue-600 bg-blue-600"} disabled={busy} onClick={()=>run()}>VRB 데이터 갱신</button></div>}
 </header>
 {(!connected||settings)&&<form autoComplete="off" className="space-y-4 rounded-2xl border bg-white p-5" onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const f=new FormData(form);void run(Object.fromEntries(f) as Config);}}>
 <h2 className="text-lg font-bold">관리자 전용 API 연결</h2>
 <p>사내 API 포털의 두 카드에서 호출 주소와 인증키를 각각 복사하세요. 파트너커넥트 서버에서 호출하며 조회 전에 입력한 연결 정보를 계정별로 암호화해 저장합니다. 다시 등록하면 기존 키를 교체합니다.</p>
 {["list","detail"].map((k,i)=><fieldset key={k}><legend className="mb-2 font-bold">{i?"VRB정보조회 (전체)":"VRB목록조회 (전체)"}</legend><div className="grid gap-2 md:grid-cols-3"><input required type="url" className="rounded-lg border p-3 md:col-span-2" name={k} placeholder="호출 주소 https://meta-api.okestro.com/…/invoke"/><input required autoComplete="new-password" name={k+"Key"} className="rounded-lg border p-3" type="password" placeholder="API 인증키"/></div></fieldset>)}
 <div className="flex justify-between"><button disabled={busy} className={btn+" bg-blue-600 text-white"}>인증키 저장 및 갱신</button>{connected&&<button type="button" className="text-red-700" disabled={busy} onClick={()=>{if(confirm("내 VRB 인증키와 저장 목록을 삭제할까요?"))void run("clear")}}>연결 삭제</button>}</div>
 </form>}
 {attempted&&<div className="rounded-lg border bg-white p-3">최근 시도 · {new Date(attempted).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})}　{diagnostic}</div>}
 {msg&&<p role="status" className="rounded-lg bg-blue-50 p-4 font-semibold text-blue-900">{msg}</p>}
 {!!time&&<>
 {!!candidates.length&&<section className="rounded-xl border border-amber-300 bg-amber-50 p-4">
 <h2 className="font-bold">VRB 연결 후보 검토 · {candidates.length}건</h2>
 <p className="mt-1 text-slate-700">사업명 유사도 65% 이상, 고객사 일치, 프로젝트 연도 차이 1년 이내인 후보만 표시합니다. 유사도는 참고용입니다. 원본 상세를 비교한 후 승인한 후보만 연결됩니다.</p>
 <div className="mt-3 space-y-2">{candidates.map(c=><div key={c.vrbNo+c.cxmsCode} className="rounded-lg bg-white p-3"><div className="flex flex-wrap items-center gap-3">
  <div className="min-w-64 flex-1"><LinkBadge tone="warn" label="VRB 미연동 · 후보"/><b className="mt-1.5 block text-lg">{c.vrbName}</b><small className="block text-sm text-slate-600">VRB {c.vrbCode} · {c.vrbNo} · {c.client}</small></div>
  <span className="font-bold text-amber-800">유사도 {Math.round(c.similarity*100)}%</span>
  <div className="min-w-64 flex-1"><b className="text-lg">{c.cxmsName}</b><small className="block text-sm text-slate-600">CXMS {c.cxmsCode} · {c.partners.map(cleanPartnerName).join(", ")||"파트너 미확인"}</small></div>
  <div className="flex gap-2"><button disabled={busy} className={btn+" border-blue-600 bg-blue-600 text-white"} onClick={()=>decide(c,true)}>승인 연결</button>
  <button disabled={busy} className={btn} onClick={()=>decide(c,false)}>거절</button></div>
 </div><CandidateDetail vrbNo={c.vrbNo} cxmsCode={c.cxmsCode}/></div>)}</div>
 </section>}
 <section className="grid grid-cols-3 gap-3">{["전체","연결","미연결"].map((s,i)=><button className={"rounded-xl border bg-white p-4 text-left "+(scope===s?"border-blue-500 ring-1 ring-blue-500":"")} key={s} onClick={()=>filter(s)}>{["전체 VRB","CXMS 연결","미연결"][i]}<b className="mt-1 block text-xl">{[rows.length,matched,rows.length-matched][i]}건</b></button>)}</section>
 <p>파트너 집계에 포함된 CXMS 사업을 코드로 대조합니다. 동일 사업의 VRB가 여러 건이면 같은 금액이 반복 표시됩니다. 파트너 귀속과 실적 합계는 변경되지 않습니다.</p>
 <section className="overflow-hidden rounded-xl border bg-white">
 <div className="flex flex-wrap items-center gap-3 p-4"><input type="search" className="min-w-48 flex-1 rounded-lg border p-3" placeholder="VRB 번호 · 사업명 · 고객사 · 파트너 검색" value={q} onChange={e=>search(e.target.value)}/><span>{filtered.length}건</span><Link className={btn} href="/dashboard/revenue/raw">원본 매출 연결 관리</Link></div>
 <div className="max-h-[65vh] overflow-auto"><table className="w-full min-w-[1040px] text-left"><thead className="sticky top-0 bg-slate-100"><tr>{["연동 여부","사업 / 프로젝트 코드","고객사","사업 · 비용 진행 상태","CXMS 파트너","인벤토리 예상 제품액","결재완료 매출 누계"].map(k=><th key={k} className="p-3.5">{k}</th>)}</tr></thead>
 <tbody>{filtered.slice(0,limit).map(r=>{const g=index.get(effective(r)),approved=!!links.approved[r.no],key=r.no+"|"+r.code,open=openKey===key;return <>
 <tr className={"border-t "+(open?"bg-blue-50":"")} key={key}>
  <td className="p-3.5"><button className="flex items-center gap-2 text-left" aria-expanded={open} onClick={()=>toggle(open?"":key)}>
   {open?<ChevronDown size={20}/>:<ChevronRight size={20}/>}
   {g?<LinkBadge tone={approved?"info":"ok"} label={approved?"VRB 승인 연결":"VRB 연동됨"}/>:<LinkBadge tone="bad" label="VRB 미연동"/>}
  </button></td>
  <td className="max-w-sm p-3.5"><button className="text-left" onClick={()=>toggle(open?"":key)}><b className="text-lg leading-7">{r.name}</b><small className="block text-sm text-slate-600">{r.code}{approved?" → 승인 연결 "+links.approved[r.no]:""} · {r.no} · {r.type}</small></button></td>
  <td className="p-3.5">{r.client}</td><td className="p-3.5">사업 {r.biz||"—"}<br/>비용 {r.cost||"—"}</td>
  <td className="p-3.5">{g?g.names.map(cleanPartnerName).join(", "):<span className="font-bold text-red-800">미확인 · 미연동</span>}</td>
  <td className="p-3.5 text-right tabular-nums">{won(g?.expected)}</td><td className="p-3.5 text-right font-bold tabular-nums">{won(g?.sales)}</td></tr>
 {open&&<tr key={key+"-detail"} className="bg-slate-50"><td colSpan={7} className="p-4">
  <div className="grid gap-3 lg:grid-cols-2">
   <section className={"rounded-2xl border-2 p-4 "+(g?"border-emerald-200 bg-emerald-50/60":"border-red-300 bg-red-50/70")}>
    <h3 className="mb-2 flex flex-wrap items-center gap-2 text-lg font-extrabold">인벤토리 · CXMS
     {g?<LinkBadge tone="ok" label="인벤토리 연결됨"/>:<LinkBadge tone="bad" label="인벤토리 미연결"/>}</h3>
    {g?<dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
      {[["프로젝트 코드",g.code],["사업명",g.name],["고객사",g.client],["파트너",g.names.map(cleanPartnerName).join(", ")],
        ["인벤토리 예상 제품액",won(g.expected)],["결재완료 매출 누계",won(g.sales)]].map(([k,v])=>
      <div key={k}><dt className="text-sm font-semibold text-slate-500">{k}</dt><dd className="break-words font-bold">{v||"미확인"}</dd></div>)}
     </dl>:<p className="font-bold">CXMS 인벤토리 사업과 연결되지 않았습니다. 프로젝트 코드 {effective(r)}로 대조한 결과입니다.</p>}
   </section>
   <section className="rounded-2xl border-2 border-blue-200 bg-blue-50/60 p-4">
    <h3 className="mb-2 flex flex-wrap items-center gap-2 text-lg font-extrabold">VRB
     {g?<LinkBadge tone={approved?"info":"ok"} label={approved?"VRB 승인 연결":"VRB 연동됨"}/>:<LinkBadge tone="bad" label="VRB 미연동"/>}</h3>
    <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
     {[["VRB 번호",r.no],["VRB 프로젝트 코드",r.code],["VRB 사업명",r.name],["고객사",r.client],
       ["사업 진행 상태",r.biz||"—"],["비용 진행 상태",r.cost||"—"],["구분",r.type]].map(([k,v])=>
     <div key={k}><dt className="text-sm font-semibold text-slate-500">{k}</dt><dd className="break-words font-bold">{v||"미확인"}</dd></div>)}
    </dl>
   </section>
  </div>
 </td></tr>}
 </>})}</tbody></table></div>
 {filtered.length>limit&&<button className="w-full p-3" onClick={()=>more(limit+100)}>더 보기</button>}
 </section>
 <details><summary className="cursor-pointer">기본 정보 표본 1건 · 응답 항목명 확인</summary><p className="mt-2 break-words">{fields.join(", ")}</p></details>
 </>}
 </main>;
}
