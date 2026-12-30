"use client";

import { useRef,useState } from "react";
import * as XLSX from "xlsx";
import { parseMonthlyTrainingGrids,type MonthlySession,type MonthlyParse } from "@/lib/excel/parse-monthly-training-attendance";
type Item={sessionId:string;row:number;company:string;name:string;status:"new"|"existing"|"review"|"saved";reason:string};
type Result={items:Item[];summary:{new:number;existing:number;review:number;saved:number}};
const labels={new:"신규 등록",existing:"기존 기록",review:"확인 필요",saved:"저장 완료"};
export function MonthlyTrainingAttendanceUpload(){
 const input=useRef<HTMLInputElement>(null);
 const [file,setFile]=useState("");
 const [data,setData]=useState<MonthlyParse|null>(null);
 const [selected,setSelected]=useState<string[]>([]);
 const [month,setMonth]=useState("");
 const [result,setResult]=useState<Result|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [filter,setFilter]=useState("all");
 const [done,setDone]=useState(false);
 const sessions=data?.sessions??[];
 const months=Array.from(new Set(sessions.map(s=>`${s.year}년 ${s.month}월`)));
 const visible=sessions.filter(s=>`${s.year}년 ${s.month}월`===month);
 const picked=sessions.filter(s=>selected.includes(s.id));
 const totals=picked.reduce((a,s)=>({attended:a.attended+s.attendees.length,absent:a.absent+s.absent,unmarked:a.unmarked+s.unmarked+s.other}),{attended:0,absent:0,unmarked:0});
 function invalidate(){setResult(null);setDone(false);setError("");setFilter("all");}
 async function read(f:File){
  setBusy(true);invalidate();setData(null);setSelected([]);setFile(f.name);
  try{
   const book=XLSX.read(await f.arrayBuffer(),{type:"array",cellDates:true,dateNF:"yyyy-mm-dd"});
   const grids=Object.fromEntries(book.SheetNames.map(n=>[n,XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[n],{header:1,raw:false,defval:"",dateNF:"yyyy-mm-dd"})]));
   const parsed=parseMonthlyTrainingGrids(grids);
   if(!parsed.sessions.length)throw new Error("월별 실제 참석 명단을 찾지 못했습니다. '26년 12월'처럼 이름을 지정한 관리 시트를 올려주세요.");
   setData(parsed);const latest=parsed.sessions[0];setMonth(`${latest.year}년 ${latest.month}월`);
   setSelected(parsed.sessions.filter(s=>s.year===latest.year&&s.month===latest.month&&s.attendees.length>0).map(s=>s.id));
  }catch(e){setError(e instanceof Error?e.message:"파일 분석 실패");}finally{setBusy(false);}
 }
 function update(id:string,patch:Partial<MonthlySession>){invalidate();setData(d=>d?{...d,sessions:d.sessions.map(s=>s.id===id?{...s,...patch}:s)}:d);}
 async function run(save:boolean){
  setBusy(true);setError("");
  try{
   const response=await fetch("/api/import/trainings/monthly-attendance",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({file_name:file,save,sessions:picked.map(s=>({...s,attendees:s.attendees}))})});
   const json=await response.json();if(!response.ok||!json.ok)throw new Error(json.message??"처리 실패");
   setResult(json);setDone(save);setFilter("all");
  }catch(e){setError(e instanceof Error?e.message:"처리 실패");if(save)setResult(null);}finally{setBusy(false);}
 }
 return <div className="space-y-4">
  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy&&e.dataTransfer.files[0])void read(e.dataTransfer.files[0]);}}>
   <input ref={input} type="file" accept=".xlsx,.xls" className="hidden" onChange={e=>{if(e.target.files?.[0])void read(e.target.files[0]);e.target.value="";}}/>
   <button type="button" disabled={busy} onClick={()=>input.current?.click()} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">정기교육 관리시트 선택</button>
   <p className="mt-2 text-xs text-slate-500">월별 시트의 '참석'만 읽습니다. 신청 DB, 불참, 공란은 교육 이력에 넣지 않습니다.</p>
   {file&&<p className="mt-2 text-sm font-medium">{file}</p>}
  </div>
  {error&&<div role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
  {data&&<><div className="flex flex-wrap items-center justify-between gap-3">
   <label className="text-sm font-semibold">교육월 <select value={month} disabled={busy} onChange={e=>{const m=e.target.value;setMonth(m);setSelected(sessions.filter(s=>`${s.year}년 ${s.month}월`===m&&s.attendees.length>0).map(s=>s.id));invalidate();}} className="ml-2 rounded-lg border border-slate-300 px-3 py-2">{months.map(m=><option key={m}>{m}</option>)}</select></label>
   <span className="text-xs text-slate-500">선택한 회차만 적용 · 기본 최신월</span>
  </div>
  <div className="grid gap-3 sm:grid-cols-3">{[{label:"실제 참석",n:totals.attended,cls:"text-blue-700"},{label:"불참",n:totals.absent,cls:"text-slate-700"},{label:"미표시·기타 (제외)",n:totals.unmarked,cls:"text-slate-700"}].map(x=><div key={x.label} className="rounded-xl border border-slate-200 p-4"><div className="text-xs text-slate-500">{x.label}</div><div className={`mt-1 text-2xl font-bold ${x.cls}`}>{x.n}건</div></div>)}</div>
  <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[820px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["선택","원본 시트","교육일 (확인 가능 시)","제품","교육 유형","참석","불참","미표시·기타"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{visible.map(s=><tr key={s.id} className="border-t border-slate-100">
  <td className="p-3"><input type="checkbox" aria-label={s.sheet+" "+s.product+" 선택"} checked={selected.includes(s.id)} disabled={busy||!s.attendees.length} onChange={e=>{setSelected(old=>e.target.checked?[...old,s.id]:old.filter(x=>x!==s.id));invalidate();}}/></td>
  <td className="p-3">{s.sheet}</td>
  <td className="p-3"><input type="date" aria-label="교육일" value={s.date} disabled={busy} onChange={e=>update(s.id,{date:e.target.value})} className="rounded border p-1"/></td>
  <td className="p-3"><select aria-label="제품" value={s.product} disabled={busy} onChange={e=>update(s.id,{product:e.target.value})} className="rounded border p-1"><option value="">확인 필요</option>{["CONTRABASS","VIOLA","CMP","TROMBONE","CONTRABASS+VIOLA"].map(p=><option key={p}>{p}</option>)}</select></td>
  <td className="p-3"><select aria-label="교육 유형" value={s.course} disabled={busy} onChange={e=>update(s.id,{course:e.target.value})} className="rounded border p-1"><option>정기교육</option><option>영업교육</option></select></td>
  <td className="p-3 font-semibold text-blue-700">{s.attendees.length}</td><td className="p-3">{s.absent}</td><td className="p-3">{s.unmarked+s.other}</td></tr>)}</tbody></table></div>
  {data.warnings.length>0&&<div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{data.warnings.join(" · ")}</div>}
  <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={()=>void run(false)} disabled={busy||!totals.attended} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy?"처리 중…":"기존 이력 대조"}</button><button type="button" onClick={()=>void run(true)} disabled={busy||done||!result?.summary.new} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">신규 참석 {result?.summary.new??0}건 저장</button><span className="text-xs text-slate-500">기존 기록과 확인 필요 건은 변경하지 않습니다. {picked.reduce((n,s)=>n+s.duplicates,0)>0&&`원본 중복 ${picked.reduce((n,s)=>n+s.duplicates,0)}건 제외.`}</span></div>
  <div className="overflow-x-auto rounded-xl border border-slate-200">
   {result?<><div className="flex flex-wrap gap-2 border-b border-slate-200 p-3 text-xs">{[["all","전체",result.items.length],["new","신규",result.summary.new],["existing","기존",result.summary.existing],["review","확인 필요",result.summary.review],["saved","저장 완료",result.summary.saved]].map(([k,l,n])=><button type="button" key={k} onClick={()=>setFilter(String(k))} className={`rounded-lg px-3 py-2 ${filter===k?"bg-slate-900 text-white":"bg-slate-100 text-slate-700"}`}>{l} {n}건</button>)}</div><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs"><tr>{["교육","회사","성명","결과","근거"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{result.items.filter(i=>filter==="all"||i.status===filter).map((i,idx)=><tr key={`${i.sessionId}-${i.row}-${idx}`} className="border-t"><td className="p-3">{sessions.find(s=>s.id===i.sessionId)?.product||"제품 미확인"}</td><td className="p-3">{i.company}</td><td className="p-3">{i.name}</td><td className="p-3 font-medium">{labels[i.status]}</td><td className="p-3 text-slate-500">{i.reason}</td></tr>)}</tbody></table></>:<table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs"><tr>{["교육","회사","성명","직무","출석"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{picked.flatMap(s=>s.attendees.map(a=><tr key={s.id+"-"+a.sourceRow} className="border-t"><td className="p-3">{s.date||s.sheet} · {s.product||"제품 확인 필요"}</td><td className="p-3">{a.company}</td><td className="p-3">{a.name}</td><td className="p-3">{a.department||"-"}</td><td className="p-3 text-emerald-700">참석</td></tr>))}</tbody></table>}
  </div></>}
 </div>;
}
