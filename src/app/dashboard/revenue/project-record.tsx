import {useEffect,useState} from "react";
import type {Item,RecordDetail} from "@/lib/cxms/model";
import type {Project} from "@/lib/cxms/projects";

type RecordRow=RecordDetail & {kind:string;ref:string;date:string};
type Props={project:Project;version:string;sale?:Item};

// Preserve evidence and the original role. A sales user ID or rep is never a byline.
export function recordText(body:string){
 return body.replace(/<\/(?:td|th)>\s*<(?:td|th)\b[^>]*>/gi,"\t")
   .replace(/<br\s*\/?>|<\/(?:p|div|tr|li)>/gi,"\n")
   .replace(/<\/?(?:table|tbody|thead|tr|th|td|p|div|span|strong|b|i|li|ul|ol|font|a)\b[^>]*>/gi,"")
   .replace(/&nbsp;|&#160;/gi," ").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&")
   .replace(/\r\n?/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
}
export function bylines(body:string){
 const roles=new Map<string,Set<string>>();
 for(const line of recordText(body).split("\n")){
   const m=line.trim().match(/^(?:[-•·]\s*)?(?:품의(?:서)?\s*)?(상신자|기안자|품의서?\s*작성자) *(?:[:：]|\t)\s*([가-힣]{2,5})(?:\s+(?:사원|주임|대리|과장|차장|부장|팀장|이사|책임|수석|선임|매니저))?$/);
   if(!m||/^(미확인|미지정|미정|미등록|미입력|없음|입력|담당자|비공개|해당없음|확인필요)$/.test(m[2]))continue;
   const role=m[1].includes("작성자")?"품의 작성자":m[1];
   const names=roles.get(role)??new Set<string>();
   roles.set(role,names.add(m[2]));
 }
 return [...roles].filter(([,names])=>names.size===1).map(([role,names])=>[role,[...names][0]]);
}

export function ProjectRecord({project,version,sale}:Props){
 if(!project.inventory?.hasRecord&&!project.orders.some(r=>r.hasRecord&&(!sale||!!sale.order&&sale.order===r.order))&&
    !(sale?sale.hasRecord:project.sales.some(r=>r.hasRecord)))return null;
 return <RecordContent key={JSON.stringify([version,project.id,project.code,sale?.order,sale?.ref])} project={project} version={version} sale={sale}/>;
}
function RecordContent({project,version,sale}:Props){
 const [records,set]=useState<RecordRow[]>([]);
 const [notice,show]=useState("상세 기록을 불러오는 중입니다.");
 const {code,id}=project;
 const ref=sale?.ref,order=sale?.order||"";
 useEffect(()=>{
   const abort=new AbortController();
   async function read(){
     try {
       const res=await fetch("/api/import/cxms/project",{method:"POST",credentials:"same-origin",cache:"no-store",
         headers:{"Content-Type":"application/json","X-CXMS-Project":"1"},
         body:JSON.stringify({version,partner:id,code,...(ref!==undefined?{ref,order}:{})}),signal:abort.signal});
       if(res.status===403)return show("");
       if(res.status===409)return show("자료가 변경됐습니다. 새로고침해 주세요.");
       if(!res.ok)throw Error();
       const {records}=await res.json();
       if(abort.signal.aborted)return;
       set(records);show("");
     }catch{if(!abort.signal.aborted)show("상세 기록을 불러올 수 없습니다. 사업을 다시 열어 주세요.");}
   }
   void read();
   return ()=>abort.abort();
 },[code,id,version,ref,order]);
 if(notice)return <p role="status" className="py-2 text-sm text-slate-600">{notice}</p>;
 if(!records.length)return null;
 return <section aria-label="CXMS 건별 기록" className="divide-y text-sm leading-6 text-slate-800">
   {records.map((r,i)=>{
     const names=bylines(r.body||"");
     const fields=[
       ["인벤토리 영업 담당",[r.team,r.owner].filter(Boolean).join(" · ")],
       ["수주 영업 담당",[r.organization,r.salesperson].filter(Boolean).join(" · ")],
       ["수주 주체",r.entity],["수주 거래처",r.orderClient],["계약명",r.contract],["계약일",r.signed],
       ["계약 기간",r.start||r.end?[r.start||"미정",r.end||"미정"].join(" ~ "):""],
       ["매출 사용자 ID",r.memberId],["매출 귀속월",r.billingMonth],["세금계산서 발행 유형 코드",r.invoiceType],["청구 구분",r.claimType]
     ].filter(([,v])=>v);
     return <article key={i} className="space-y-2 py-3 [overflow-wrap:anywhere]">
       {r.kind!=="영업기회"&&<h4 className="font-bold">{r.kind} 기록 <span className="ml-1 font-normal text-slate-500">{r.ref} · {r.date}</span></h4>}
       {r.title&&<p className="font-semibold">{r.title}</p>}
       <div className="flex flex-wrap gap-2">
         {names.map(([role,name])=><span key={role} className="rounded-md bg-blue-50 px-2 text-blue-900">{role}　<b>{name}</b> · 수주 본문 표기</span>)}
         {r.state&&<span className="rounded-md bg-slate-100 px-2">수주 기록 상태　{r.state}</span>}
       </div>
       {!!fields.length&&<dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
        {fields.map(([label,value])=><div className="flex flex-wrap gap-x-3" key={label}><dt className="text-slate-500">{label}</dt><dd className="font-medium">{value}</dd></div>)}
       </dl>}
       {r.body&&<details className="rounded-lg bg-slate-50 p-3">
         <summary className="cursor-pointer font-semibold text-blue-800">수주 기록 본문 보기</summary>
         <p className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap">{recordText(r.body)}</p>
       </details>}
     </article>;
   })}
 </section>;
}
