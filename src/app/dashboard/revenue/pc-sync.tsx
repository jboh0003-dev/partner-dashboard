"use client";
import {useEffect,useState} from "react";
import {Check,Copy,Download,MousePointerClick,RefreshCw} from "lucide-react";
import {CxmsHistory} from "./history";

const baseCommand='python "$env:USERPROFILE\\Downloads\\CXMS_Sync_v3.py"';
export function Setup({open=false,version=null}:{open?:boolean;version?:string|null}) {
  const [copied,mark]=useState("");
  const [manual,show]=useState("");
  async function copy(details:boolean){
    const command=details?baseCommand.replace("Sync_v3","Sync_Details_v4"):baseCommand;
    try{
      await navigator.clipboard.writeText(command);
      mark(command);show("");
    }catch{mark("");show(command)}
  }
  return <details open={open} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <summary className="cursor-pointer text-base font-bold">회사 PC에서 CXMS 갱신</summary>
    <p className="mt-3 text-sm leading-6 text-slate-700">목동 VPN에 연결하고 아래 파일을 실행하세요. DB 비밀번호를 입력한 뒤 자동으로 열린 화면에서 확인번호 6자리를 입력하면 모든 사업이 한 번에 갱신됩니다.</p>
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <a className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-sm font-bold text-white" href="/api/import/cxms/desktop?details=1" download="CXMS_Sync_Details_v4.py"><Download size={16}/>건별 상세 갱신 파일 받기 · v4</a>
      <a className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-semibold" href="/api/import/cxms/desktop?bat=1" download="CXMS_Sync_Run.bat"><MousePointerClick size={15}/>더블클릭 실행 파일 받기</a>
      <button className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-semibold" onClick={()=>copy(true)}>
        {copied.includes("Details_v4")?<Check size={15}/>:<Copy size={15}/>}{copied.includes("Details_v4")?"PowerShell에 붙여넣으세요":"상세 갱신 명령 복사"}
      </button>
    </div>
    <p className="mt-2 text-xs leading-5 text-slate-600">수집 파일과 실행 파일을 같은 폴더에 두고 CXMS_Sync_Run.bat을 더블클릭하면 PowerShell 명령 없이 실행됩니다.</p>
    <p className="mt-2 text-xs leading-5 text-slate-600">영업 담당·부서, 계약 정보, 수주 기록 원문·상태, 매출 사용자 ID·청구 정보를 실적과 함께 저장합니다. 상세 기록과 파트너 집계 외 매출은 갱신을 승인한 관리자만 볼 수 있습니다.</p>
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-semibold text-slate-700">영업 기록 없이 실적만 갱신</summary>
      <p className="my-2 text-xs text-amber-800">실적만 갱신하면 저장된 영업 상세 기록도 다음 화면에서 사라집니다.</p>
      <div className="flex flex-wrap gap-4"><a className="underline" href="/api/import/cxms/desktop" download="CXMS_Sync_v3.py">실적 갱신 파일 받기</a>
      <button className="underline" onClick={()=>copy(false)}>{copied===baseCommand?"PowerShell에 붙여넣으세요":"실적 전용 명령 복사"}</button></div>
    </details>
    {manual&&<code className="mt-3 block select-all break-all rounded-lg bg-slate-100 p-3 text-sm">{manual}</code>}
    <CxmsHistory version={version}/>
  </details>;
}

export function Approve({id,version}:{id:string;version:string|null}) {
  const [pin,setPin]=useState(""),[error,setError]=useState(""),[busy,submitting]=useState(false);
  const [waiting,wait]=useState(false);
  useEffect(()=>{
    if(!waiting)return;
    let active=true;
    const tick=setInterval(async()=>{
      try{
        const res=await fetch("/api/import/cxms/approve",{cache:"no-store"});
        if(!active||!res.ok)return;
        const next=await res.json();
        if(active&&next.version&&next.version!==version)window.location.replace("/dashboard/revenue");
      }catch{ /* Retry briefly while the collector submits the report. */ }
    },3000);
    const stop=setTimeout(()=>{
      wait(false);setError("저장 완료를 확인하지 못했습니다. PowerShell의 전송 결과와 확인번호를 확인하세요.");
    },45000);
    return ()=>{active=false;clearInterval(tick);clearTimeout(stop)};
  },[waiting,version]);
  return <main className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
    <p className="text-sm font-semibold text-slate-500">Partner Connect · 매출분석</p>
    <h1 className="my-3 text-2xl font-bold">CXMS 실적 저장 승인</h1>
    <p className="mb-5 text-sm leading-6 text-slate-700">PowerShell에서 상세 기록 포함 여부와 확인번호를 확인하세요. 파트너 집계 외 결재완료 매출은 승인한 관리자 전용으로 저장됩니다. 승인한 이번 조회 결과로 사내 매출분석 자료를 {version?"교체합니다.":"등록합니다."}</p>
    {waiting?<div role="status" className="flex items-center gap-2 rounded-xl bg-slate-100 p-4 text-sm">
      <RefreshCw size={16} className="animate-spin"/> 전송을 기다리는 중입니다. PowerShell 창을 열어 두세요.
    </div>:<form onSubmit={async e=>{
      e.preventDefault();if(busy||pin.length!==6)return;
      submitting(true);setError("");
      try{
        const res=await fetch("/api/import/cxms/approve",{method:"POST",headers:{"Content-Type":"application/json","X-CXMS-Import":"1"},body:JSON.stringify({id,pin,version})});
        const result=await res.json();
        if(!res.ok||!result.ok){setError(result.message||"승인에 실패했습니다.");return;}
        wait(true);
      }catch{setError("접속 상태와 관리자 로그인을 확인하세요.");}
      finally{submitting(false)}
    }}>
      <label htmlFor="cxms-code" className="text-sm font-semibold">전송 확인번호 6자리</label>
      <input id="cxms-code" className="my-3 block w-full rounded-xl border p-3 text-center font-mono text-2xl tracking-[0.4em]" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,"").slice(0,6))} required/>
      <button type="submit" disabled={busy||pin.length!==6} className="w-full rounded-xl bg-black p-3 font-bold text-white disabled:opacity-40">저장 승인</button>
    </form>}
    {error&&<p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    <p className="mt-5 text-xs text-slate-500">DB 비밀번호는 이 화면에 입력하지 마세요.</p>
    <a href="/dashboard/revenue" className="mt-4 block text-sm underline">매출분석으로 돌아가기</a>
  </main>;
}
