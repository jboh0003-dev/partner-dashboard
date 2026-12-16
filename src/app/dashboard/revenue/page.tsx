import { redirect } from "next/navigation";
import { getCachedViewerAuthContext } from "@/lib/auth/require-admin";
import { canViewRevenue, currentReport, partnerDirectory } from "./storage";
import {Approve} from "./pc-sync";
import Revenue from "./revenue";

export const dynamic = "force-dynamic";

export default async function RevenuePage({searchParams}:{searchParams:Promise<{partner?:string;cxmsPc?:string;business?:string}>}) {
  const auth=await getCachedViewerAuthContext();
  if (!canViewRevenue(auth)) redirect("/dashboard");
  const params=await searchParams;
  try {
    const [directory,snapshot]=await Promise.all([partnerDirectory(),currentReport()]);
    if(typeof params.cxmsPc==="string" && /^[0-9a-f]{64}$/.test(params.cxmsPc)){
      return auth.isAdmin
        ? <Approve id={params.cxmsPc} version={snapshot?.version??null}/>
        : <p role="alert">관리자 계정으로 로그인한 뒤 PC에서 갱신해 주세요.</p>;
    }
    // Reconciliation totals include business outside the partner list. Only admins need these.
    if (snapshot && !auth.isAdmin) snapshot.report.checks=[];
    const selected=directory.some(p=>p.id===params.partner)?params.partner!:"";
    const initialCategory=params.business==="solution"?"솔루션":params.business==="maintenance"?"유지보수":"전체";
    return <Revenue key={(snapshot?.version??"empty")+selected+initialCategory} initialCategory={initialCategory} admin={auth.isAdmin}
      directory={directory} snapshot={snapshot} selected={selected}/>;
  } catch {
    return <section role="alert" className="ui-card p-6">
      저장된 CXMS 실적을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.
    </section>;
  }
}
