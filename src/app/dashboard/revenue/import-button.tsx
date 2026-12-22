"use client";
import {useRef,useState} from "react";
import {FileUp,LoaderCircle} from "lucide-react";
import {projectExport} from "@/lib/cxms/source";
import type {Snapshot} from "@/lib/cxms/model";

async function readExport(file:File) {
  if(!file.size)throw Error("빈 파일입니다. CXMS_Local.json의 크기를 확인하세요.");
  if(file.size>64*1024*1024)throw Error("파일이 64MB보다 큽니다. 전체 DB 백업 대신 CXMS_Local.json을 선택하세요.");
  let bytes:Uint8Array;
  try { bytes=new Uint8Array(await file.arrayBuffer()); }
  catch { throw Error("브라우저에서 파일을 열 수 없습니다. 회사 PC의 파일 읽기 권한을 확인하세요."); }
  const encoding=bytes[0]===255&&bytes[1]===254?"utf-16le":bytes[0]===254&&bytes[1]===255?"utf-16be":"utf-8";
  let text:string;
  try { text=new TextDecoder(encoding,{fatal:true}).decode(bytes); }
  catch { throw Error("텍스트 형식을 읽지 못했습니다. 추출 원본인지, 회사 보안 문서로 변환됐는지 확인하세요."); }
  return projectExport(text);
}

export function ImportButton({snapshot}:{snapshot:Snapshot|null}){
  const [step,setStep]=useState("");
  const [message,alertUser]=useState("");
  const busy=useRef(false);
  async function upload(file:File) {
    if(busy.current)return;
    busy.current=true;
    alertUser("");
    setStep("원본 확인 중");
    try {
      const data=await readExport(file);
      if(snapshot && Date.parse(data.time)<Date.parse(snapshot.report.time)) {
        throw Error("이미 더 최신 자료가 저장되어 있습니다.");
      }
      const before=snapshot?.report;
      if(before && (data.invt.length<before.inventory*0.8 || data.btndr.length<before.orders*0.8 || data.sales.length<before.sales*0.8)) {
        if(!window.confirm("기존 자료보다 20% 이상 줄어든 항목이 있습니다. 인벤토리 "+data.invt.length+"건, 수주 "+data.btndr.length+"건, 매출 "+data.sales.length+"건으로 교체할까요?"))return;
      }
      if (data.sales.some(row=>row.mber_id||row.sls_bln_mm||row.txiv_pblcn_type_cd||row.sls_clm_se_vl)||data.btndr.some(row=>row.ord_perf_slmn||row.orgnz_nm||row.btndr_mnbd_nm||row.cnsl_cn||row.cnsl_stts||row.cnsl_ttl_nm||row.btndr_ctrct_nm||row.ctrct_dt||row.ctrct_sdt||row.ctrct_edt)||data.invt.some(row=>row.mber_nm||row.dept_nm)) {
        if(!window.confirm("이 파일에 영업 담당, 계약, 매출 사용자 ID 또는 CXMS 상세 기록이 포함되어 있습니다. 승인 관리자 전용으로 함께 저장할까요? 취소하면 전송하지 않습니다."))return;
      }
      const body=new Blob([JSON.stringify(data)],{type:"application/json"});
      const gzip=typeof CompressionStream!=="undefined";
      const payload=gzip?await new Response(body.stream().pipeThrough(new CompressionStream("gzip"))).blob():body;
      if(payload.size>4_300_000)throw Error("전송 크기 제한을 초과했습니다. 최신 Chrome 또는 Edge에서 다시 시도하세요.");
      setStep("DB 저장 및 대조 중");
      let res:Response;
      try {
        res=await fetch("/api/import/cxms",{method:"POST",cache:"no-store",body:payload,
          headers:{"Content-Type":gzip?"application/gzip":"application/json","X-CXMS-Import":"1","X-CXMS-Version":snapshot?.version??""}});
      } catch {
        throw Error("파일은 읽었지만 서버 응답을 받지 못했습니다. 새로고침해 마지막 수집 시각을 확인하세요.");
      }
      if(res.status===401||res.status===403||res.redirected)throw Error("관리자 계정으로 다시 로그인하세요.");
      if(res.status===413)throw Error("파일이 서버 전송 한도를 초과했습니다.");
      const result=await res.json().catch(()=>null);
      if(!res.ok||!result?.ok)throw Error(result?.message||"서버에서 저장 여부를 확인하지 못했습니다. 새로고침해 주세요.");
      if(result.unchanged){alertUser("이미 같은 자료가 저장돼 있습니다.");return;}
      setStep("저장 완료");
      // Fetch the persisted report from the server, including after a hard reload.
      window.location.reload();
    } catch(e) { alertUser(e instanceof Error?e.message:"파일을 열 수 없습니다."); }
    finally { busy.current=false;setStep(""); }
  }
  return <div className="flex max-w-md flex-col items-start gap-2 sm:items-end">
    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/40 bg-white px-4 py-2.5 text-sm font-bold text-slate-950 focus-within:ring-2">
      {step?<LoaderCircle className="animate-spin" size={16}/>:<FileUp size={16}/>}
      {step||("파일로 저장")}
      <input type="file" disabled={!!step} className="sr-only" accept=".json,application/json" onChange={e=>{
        const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void upload(file);
      }}/>
    </label>
    {message&&<p role="alert" className="rounded-lg bg-white px-3 py-2 text-sm font-medium text-slate-900">{message}</p>}
  </div>;
}
