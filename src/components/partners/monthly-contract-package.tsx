"use client";

import { useEffect, useState } from "react";
import { Download, FileArchive, RefreshCw } from "lucide-react";

type FileRef = { id:string; name:string; size:number; type:string };
type Row = {
  id:string; name:string; date:string; grade:string; application:FileRef[]; missing:string[];
  hasApplication:boolean; contract:FileRef[]; generate:Record<string,string|undefined>|null; contractReady:boolean;
};
type Mode = "application" | "contract";
const MAX_BYTES = 150 * 1024 * 1024;

function safeName(value:string) {
  return value.replace(/[\\/:*?"<>|\x00-\x1f]/g,"_").replace(/^\.+|[. ]+$/g,"").trim().slice(0,180) || "문서";
}
function monthNow() {
  return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit"}).format(new Date());
}
function headerName(response:Response, fallback:string) {
  const match = response.headers.get("content-disposition")?.match(/filename\*=UTF-8''([^;]+)/i);
  try { return match ? decodeURIComponent(match[1]) : fallback; } catch { return fallback; }
}
async function checkedBlob(response:Response) {
  if (!response.ok) {
    const body = await response.json().catch(()=>null);
    throw new Error(body?.message || "문서 다운로드 실패 ("+response.status+")");
  }
  const blob = await response.blob();
  if (!blob.size || blob.type.includes("text/html") || blob.type.includes("application/json"))
    throw new Error("정상적인 문서를 받지 못했습니다. 다시 로그인하거나 문서 상태를 확인해 주세요.");
  return blob;
}

export function MonthlyContractPackage() {
  const [month,setMonth] = useState(monthNow);
  const [rows,setRows] = useState<Row[]>([]);
  const [selected,setSelected] = useState<string[]>([]);
  const [loading,setLoading] = useState(true);
  const [refresh,setRefresh] = useState(0);
  const [busy,setBusy] = useState<Mode|null>(null);
  const [progress,setProgress] = useState("");
  const [error,setError] = useState("");
  const [loadedMonth,setLoadedMonth] = useState("");
  useEffect(()=>{
    const controller = new AbortController();
    setRows([]); setSelected([]); setLoading(true); setError(""); setProgress(""); setLoadedMonth("");
    fetch("/api/admin/contract-export/monthly?month="+encodeURIComponent(month),{cache:"no-store",signal:controller.signal})
      .then(async r=>{
        const body = await r.json();
        if(!r.ok || !body.ok) throw new Error(body.message || "조회 실패");
        if(controller.signal.aborted) return;
        const items:Row[]=body.rows;
        setRows(items); setSelected(items.map(p=>p.id)); setLoadedMonth(month);
      })
      .catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:"조회 실패");})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[month,refresh]);
  const chosen=rows.filter(r=>selected.includes(r.id));
  const applicationBlocked=chosen.some(r=>!r.hasApplication);
  const contractBlocked=chosen.some(r=>!r.contractReady);
  const locked=loading || busy!==null || loadedMonth!==month;

  async function download(mode:Mode) {
    if(locked || !chosen.length || (mode==="application"?applicationBlocked:contractBlocked))return;
    setBusy(mode); setError(""); setProgress("문서 준비 중…");
    try {
      const {default:JSZip}=await import("jszip");
      const zip=new JSZip();
      let bytes=0, total=0;
      const paths=new Set<string>();
      const planned=chosen.reduce((sum,row)=>sum+(mode==="application"?row.application:row.contract).reduce((n,f)=>n+f.size,0),0);
      if(planned>MAX_BYTES)throw new Error("선택 문서가 150MB를 초과합니다. 업체를 나누어 다운로드해 주세요.");
      function unique(folder:string,name:string) {
        const base=safeName(name);
        let path=folder+"/"+base, n=2;
        while(paths.has(path.toLowerCase())){
          const dot=base.lastIndexOf(".");
          const suffix=" ("+(n++)+")";
          path=folder+"/"+(dot>0?base.slice(0,dot)+suffix+base.slice(dot):base+suffix);
        }
        paths.add(path.toLowerCase());return path;
      }
      async function add(folder:string,name:string,blob:Blob) {
        bytes+=blob.size;
        if(bytes>MAX_BYTES)throw new Error("문서가 150MB를 초과합니다. 업체를 나누어 다운로드해 주세요.");
        // Uploaded submission ZIPs normally arrive as individual stored documents. Do not nest ZIPs.
        if(/\.zip$/i.test(name)){
          const nested=await JSZip.loadAsync(await blob.arrayBuffer());
          const entries=Object.values(nested.files).filter(f=>!f.dir);
          if(!entries.length || entries.length>200)throw new Error("압축 원본을 확인해 주세요: "+name);
          for(const entry of entries){
            const leaf=entry.name.split("/").pop()||"문서";
            if(/\.zip$/i.test(leaf))throw new Error("중첩 ZIP 원본을 확인해 주세요: "+name);
            const data=await entry.async("uint8array"); bytes+=data.byteLength;
            if(bytes>MAX_BYTES)throw new Error("압축 해제 용량이 너무 큽니다.");
            zip.file(unique(folder,leaf),data);total++;
          }
        }else{zip.file(unique(folder,name),await blob.arrayBuffer());total++;}
      }
      for(let i=0;i<chosen.length;i++){
        const row=chosen[i], folder=safeName(row.name);
        setProgress((i+1)+"/"+chosen.length+" "+row.name+" 처리 중…");
        try {
          const files=mode==="application"?row.application:row.contract;
          for(const f of files){
            const response=await fetch("/api/partners/documents/"+encodeURIComponent(f.id)+"/download",{cache:"no-store"});
            const blob=await checkedBlob(response);
            await add(folder,f.name,blob);
          }
          if(mode==="contract" && row.generate){
            const response=await fetch("/api/partner-application/contract",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(row.generate)});
            const blob=await checkedBlob(response);
            if(!blob.type.includes("application/pdf"))throw new Error("계약서 PDF가 반환되지 않았습니다.");
            await add(folder,headerName(response,row.name+"_파트너계약서.pdf"),blob);
          }
        }catch(e){throw new Error(row.name+": "+(e instanceof Error?e.message:"처리 실패"));}
      }
      if(!total)throw new Error("다운로드할 파일이 없습니다.");
      setProgress("ZIP 압축 중…");
      const archive=await zip.generateAsync({type:"blob",compression:"STORE"});
      const url=URL.createObjectURL(archive), a=document.createElement("a");
      const [year, monthNumber] = month.split("-").map(Number);
      const quarter = Math.ceil(monthNumber / 3);
      a.href=url;
      a.download=mode==="application"
        ? `${year}년 ${quarter}분기(${monthNumber}월) 파트너 신청서.zip`
        : `${year}년${quarter}분기(${monthNumber}월)파트너계약서.zip`;
      document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
      setProgress(chosen.length+"개사 · "+total+"개 파일 ZIP 다운로드 요청 완료");
    }catch(e){setError(e instanceof Error?e.message:"ZIP 생성 실패");setProgress("");}
    finally{setBusy(null);}
  }
  return <section className="ui-card mb-5 p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-950"><FileArchive size={20} className="text-blue-600"/> 월별 계약품의 자료</h2>
        <p className="mt-1 text-sm text-slate-500">계약월과 대상 업체를 선택하여 신청서와 계약서를 각각 압축합니다.</p>
      </div>
      <div className="flex items-center gap-2">
        <input aria-label="계약월" type="month" value={month} onChange={e=>setMonth(e.target.value)} disabled={!!busy} className="ui-input" />
        <button type="button" disabled={!!busy||loading} onClick={()=>setRefresh(n=>n+1)} className="ui-btn-secondary"><RefreshCw size={15}/> 갱신</button>
      </div>
    </div>
    <div className="my-4 flex flex-wrap items-center gap-3 text-sm">
      <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={rows.length>0&&chosen.length===rows.length} disabled={locked||!rows.length} onChange={e=>setSelected(e.target.checked?rows.map(r=>r.id):[])}/> 전체 선택</label>
      <span className="text-slate-500">{rows.length}개사 중 {chosen.length}개사 선택</span>
      <div className="flex flex-wrap gap-2 sm:ml-auto">
        <button type="button" className="ui-btn-secondary" disabled={locked||!chosen.length||applicationBlocked} onClick={()=>download("application")}><Download size={16}/> 신청서 ZIP ({chosen.length}개사)</button>
        <button type="button" className="ui-btn-accent" disabled={locked||!chosen.length||contractBlocked} onClick={()=>download("contract")}><Download size={16}/> 계약서 ZIP ({chosen.length}개사)</button>
      </div>
    </div>
    {error&&<p role="alert" className="my-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {progress&&<p role="status" className="my-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">{progress}</p>}
    {loading?<p className="py-5 text-sm text-slate-500">계약 자료 확인 중…</p>:!rows.length?<p className="py-5 text-sm text-slate-500">해당 월 계약 대상이 없습니다.</p>:
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-3">선택</th><th className="p-3">파트너</th><th className="p-3">계약일</th><th className="p-3">등급</th><th className="p-3">신청서·증빙</th><th className="p-3">계약서</th></tr></thead>
        <tbody>{rows.map(r=><tr key={r.id} className="border-b border-slate-100">
          <td className="p-3"><input aria-label={r.name+" 선택"} type="checkbox" checked={selected.includes(r.id)} disabled={locked} onChange={e=>setSelected(old=>e.target.checked?[...old,r.id]:old.filter(id=>id!==r.id))}/></td>
          <td className="p-3 font-semibold">{r.name}</td><td className="p-3 whitespace-nowrap">{r.date}</td><td className="p-3">{r.grade}</td>
          <td className="p-3"><span className={r.missing.length?"text-amber-700":"text-emerald-700"}>{r.application.length}개 파일{r.missing.length?" · 확인 필요":" · 등록 완료"}</span>{r.missing.length>0&&<p className="text-xs text-amber-700">미등록: {r.missing.join(", ")}</p>}</td>
          <td className="p-3"><span className={r.contractReady?"text-emerald-700":"text-rose-700"}>{r.generate?"PDF 생성 가능":r.contractReady?"등록본 사용":"계약 정보 확인 필요"}</span></td>
        </tr>)}</tbody>
      </table></div>}
    <p className="mt-3 text-xs text-slate-500">신청서 원본이 없거나 계약정보가 부족한 업체는 해당 ZIP에서 선택 해제 후 진행하세요. 미등록 증빙은 위에 표시합니다. 계약서 등록본이 없는 경우 기존 양식으로 생성합니다(서명 완료본 아님). 원본 DB·파일은 변경하지 않습니다.</p>
  </section>;
}
