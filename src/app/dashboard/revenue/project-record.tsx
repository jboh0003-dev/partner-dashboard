import {useEffect,useState} from "react";
import type {RecordDetail} from "./model";
import type {Project} from "./projects";

export function ProjectRecord({project,version}:{project:Project;version:string}){
 const [records,set]=useState<RecordDetail[]>([]);
 const [notice,show]=useState("기록 확인 중…");
 const {code,id}=project;
 useEffect(()=>{
   const abort=new AbortController();
   async function read(){
     try {
       const res=await fetch("/api/import/cxms/project",{method:"POST",credentials:"same-origin",cache:"no-store",
         headers:{"Content-Type":"application/json","X-CXMS-Project":"1"},
         body:JSON.stringify({version,partner:id,code}),signal:abort.signal});
       if(res.status===403)return show("최근 자료 저장을 승인한 관리자만 영업 기록을 볼 수 있습니다.");
       if(res.status===409)return show("자료가 변경됐습니다. 새로고침해 주세요.");
       if(!res.ok)throw Error();
       const {records}=await res.json();
       if(abort.signal.aborted)return;
       set(records);
       show(records.length?"":"저장된 상세 기록이 없습니다. PC 갱신 시 v3에서 ‘프로젝트 상세 포함’을 선택하면 등록된 내용을 확인할 수 있습니다.");
     }catch{if(!abort.signal.aborted)show("상세 기록을 불러올 수 없습니다. 사업을 다시 열어 주세요.");}
   }
   void read();
   return ()=>abort.abort();
 },[code,id,version]);
 return <section className="my-3 space-y-2 rounded-xl border bg-white p-4 text-sm leading-6 text-slate-800">
   <h4 className="font-bold">CXMS 영업 기록</h4>
   {notice&&<p role="status" className="text-xs leading-5 text-slate-600">{notice}</p>}
   {records.map((r,i)=><article key={i} className="space-y-1 break-words border-t pt-2">
     {(r.team||r.owner)&&<p>영업 담당　{[r.team,r.owner].filter(Boolean).join(" · ")}</p>}
     {r.contract&&<p className="font-semibold">{r.contract}</p>}
     {r.signed&&<p>계약일　{r.signed}</p>}
     {(r.start||r.end)&&<p>계약 기간　{r.start||"미정"} ~ {r.end||"미정"}</p>}
     {(r.title||r.state)&&<p className="font-semibold">{[r.title,r.state].filter(Boolean).join(" · ")}</p>}
     {r.body&&<p className="max-h-72 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{r.body}</p>}
   </article>)}
   <p className="text-xs text-slate-500">현재 공유 범위에 첨부파일과 전자결재 원문 링크는 없습니다.</p>
 </section>;
}
