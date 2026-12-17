import {useEffect,useState} from "react";
import type {RecordDetail} from "./model";
import type {Project} from "./projects";

export function ProjectRecord({project,version}:{project:Project;version:string}){
 if(!project.inventory?.hasRecord&&!project.orders.some(r=>r.hasRecord)&&!project.sales.some(r=>r.hasRecord))return null;
 return <RecordContent key={JSON.stringify([version,project.id,project.code])} project={project} version={version}/>;
}

function RecordContent({project,version}:{project:Project;version:string}){
 const [records,set]=useState<RecordDetail[]>([]);
 const [notice,show]=useState("");
 const {code,id}=project;
 useEffect(()=>{
   const abort=new AbortController();
   async function read(){
     try {
       const res=await fetch("/api/import/cxms/project",{method:"POST",credentials:"same-origin",cache:"no-store",
         headers:{"Content-Type":"application/json","X-CXMS-Project":"1"},
         body:JSON.stringify({version,partner:id,code}),signal:abort.signal});
       if(res.status===403)return;
       if(res.status===409)return show("자료가 변경됐습니다. 새로고침해 주세요.");
       if(!res.ok)throw Error();
       const {records}=await res.json();
       if(abort.signal.aborted)return;
       set(records.filter((r:RecordDetail)=>Object.values(r).some(v=>v?.trim())));
     }catch{if(!abort.signal.aborted)show("상세 기록을 불러올 수 없습니다. 사업을 다시 열어 주세요.");}
   }
   void read();
   return ()=>abort.abort();
 },[code,id,version]);
 if(notice)return <p role="status" className="py-2 text-sm text-amber-800">{notice}</p>;
 if(!records.length)return null;
 return <section className="my-3 space-y-2 rounded-xl border bg-white p-4 text-sm leading-6 text-slate-800">
   <h4 className="font-bold">CXMS 영업 기록</h4>
   {records.map((r,i)=><article key={i} className="space-y-1 break-words border-t pt-2">
     {(r.team||r.owner)&&<p>영업 담당　{[r.team,r.owner].filter(Boolean).join(" · ")}</p>}
     {r.contract&&<p className="font-semibold">{r.contract}</p>}
     {r.signed&&<p>계약일　{r.signed}</p>}
     {(r.start||r.end)&&<p>계약 기간　{r.start||"미정"} ~ {r.end||"미정"}</p>}
     {(r.title||r.state)&&<p className="font-semibold">{[r.title,r.state].filter(Boolean).join(" · ")}</p>}
     {r.body&&<p className="max-h-72 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{r.body}</p>}
   </article>)}
 </section>;
}
