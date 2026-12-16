import { redirect } from "next/navigation";
import { getCachedViewerAuthContext } from "@/lib/auth/require-admin";
import { canViewRevenue, currentReport, partnerDirectory } from "./storage";
import {Approve} from "./pc-sync";
import Revenue from "./revenue";

export const dynamic = "force-dynamic";

export default async function RevenuePage({searchParams}:{searchParams:Promise<{partner?:string;cxmsPc?:string;business?:string;view?:string}>}) {
  const auth=await getCachedViewerAuthContext();
  if (!canViewRevenue(auth)) redirect("/dashboard");
  const params=await searchParams;
  try {
    const [directory,snapshot]=await Promise.all([partnerDirectory(),currentReport(auth.role==="admin"?auth.user?.id:undefined)]);
    if(typeof params.cxmsPc==="string" && /^[0-9a-f]{64}$/.test(params.cxmsPc)){
      return auth.isAdmin
        ? <Approve id={params.cxmsPc} version={snapshot?.version??null}/>
        : <p role="alert">관리자 계정으로 로그인한 뒤 PC에서 갱신해 주세요.</p>;
    }
    // Reconciliation totals include business outside the partner list. Only admins need these.
    if(snapshot){
      if(!auth.isAdmin)snapshot.report.checks=[];
      // Fetch restricted CXMS text only for a single project on an explicit request.
      for(const row of snapshot.report.rows)delete row.detail;
    }
    const selected=directory.some(p=>p.id===params.partner)?params.partner!:"";
    const initialCategory=params.business==="solution"?"솔루션":params.business==="maintenance"?"유지보수":params.business==="all"&&params.view!=="projects"?"전체 매출":"전체";
    return <Revenue key={(snapshot?.version??"empty")+selected+initialCategory+params.view} initialCategory={initialCategory} tracking={params.view==="projects"} admin={auth.role==="admin"}
      directory={directory} snapshot={snapshot} selected={selected}/>;
  } catch {
    return <section role="alert" className="ui-card p-6">
      저장된 CXMS 실적을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.
    </section>;
  }
}
