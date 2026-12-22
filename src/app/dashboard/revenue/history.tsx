"use client";
import {useEffect,useState} from "react";
import {History as HistoryIcon,RotateCcw} from "lucide-react";

type Entry={id:string;collectedAt:string;savedAt:string;orders:number|null;sales:number|null;
  approvedCount:number|null;approvedTotal:number|null};

const fmtTime=(s:string)=>new Date(s).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",hour12:false});
const fmtWon=(n:number|null)=>n==null?"—":n.toLocaleString("ko-KR")+"원";

export function CxmsHistory({version}:{version:string|null}) {
  const [state,setState]=useState<{applied:boolean;history:Entry[]}|null>(null);
  const [armed,setArmed]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    fetch("/api/import/cxms/history",{cache:"no-store"})
      .then(r=>r.ok?r.json():null)
      .then(d=>{if(active&&d?.ok)setState({applied:d.applied,history:d.history});})
      .catch(()=>{});
    return ()=>{active=false};
  },[]);
  async function rollback(id:string){
    if(busy)return;
    if(armed!==id){setArmed(id);setError("");return;}
    setBusy(true);setError("");
    try{
      const res=await fetch("/api/import/cxms/history",{method:"POST",
        headers:{"Content-Type":"application/json","X-CXMS-Import":"1"},
        body:JSON.stringify({id,version})});
      const result=await res.json();
      if(!res.ok||!result.ok){setError(result.message||"롤백에 실패했습니다.");setArmed("");return;}
      window.location.replace("/dashboard/revenue");
    }catch{setError("접속 상태와 관리자 로그인을 확인하세요.");setArmed("");}
    finally{setBusy(false)}
  }
  return <details className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
    <summary className="flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
      <HistoryIcon size={15}/>동기화 이력 · 롤백
    </summary>
    {state===null?<p className="mt-2 text-xs text-slate-600">이력을 불러오는 중입니다.</p>
    :!state.applied?<p className="mt-2 text-xs leading-5 text-slate-600">
      동기화 이력 마이그레이션이 아직 적용되지 않았습니다. 적용 전까지 갱신은 기존처럼 동작하고, 이력은 쌓이지 않습니다.</p>
    :state.history.length===0?<p className="mt-2 text-xs text-slate-600">
      아직 보관된 이전 스냅샷이 없습니다. 다음 갱신부터 최근 10개까지 보관됩니다.</p>
    :<div className="mt-3 overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-xs">
      <thead><tr className="text-slate-500">
        <th className="p-2">수집 시각</th><th className="p-2">저장 시각</th>
        <th className="p-2 text-right">수주</th><th className="p-2 text-right">매출</th>
        <th className="p-2 text-right">결재완료</th><th className="p-2 text-right">결재완료 합계</th>
        <th className="p-2"></th></tr></thead>
      <tbody>{state.history.map(h=><tr key={h.id} className="border-t border-slate-200">
        <td className="p-2">{fmtTime(h.collectedAt)}</td>
        <td className="p-2">{fmtTime(h.savedAt)}</td>
        <td className="p-2 text-right">{h.orders??"—"}</td>
        <td className="p-2 text-right">{h.sales??"—"}</td>
        <td className="p-2 text-right">{h.approvedCount??"—"}</td>
        <td className="p-2 text-right">{fmtWon(h.approvedTotal)}</td>
        <td className="p-2 text-right">
          <button disabled={busy} onClick={()=>rollback(h.id)}
            className={"inline-flex items-center gap-1 rounded-md border px-2 py-1 font-semibold disabled:opacity-40 "+
              (armed===h.id?"border-red-300 bg-red-50 text-red-700":"bg-white")}>
            <RotateCcw size={13}/>{armed===h.id?"정말 롤백":"롤백"}
          </button>
        </td></tr>)}</tbody></table>
      <p className="mt-2 text-xs text-slate-600">롤백하면 현재 자료도 이력에 보관되므로 되돌릴 수 있습니다.</p>
    </div>}
    {error&&<p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
  </details>;
}
