import { redirect } from "next/navigation";
import { getCachedViewerAuthContext } from "@/lib/auth/require-admin";
import { canViewRevenue, currentReport, partnerDirectory } from "./storage";
import {Approve} from "./pc-sync";
import Revenue from "./revenue";

export const dynamic = "force-dynamic";

export default async function RevenuePage({searchParams}:{searchParams:Promise<{partner?:string;cxmsPc?:string;business?:string;view?:string;through?:string;month?:string;project?:string;sale?:string}>}) {
  const auth=await getCachedViewerAuthContext();
  if (!canViewRevenue(auth)) redirect("/dashboard");
  const params=await searchParams;
  try {
    const [directory,snapshot]=await Promise.all([partnerDirectory(),currentReport(auth.role==="admin"?auth.user?.id:undefined,true)]);
    if(typeof params.cxmsPc==="string" && /^[0-9a-f]{64}$/.test(params.cxmsPc)){
      return auth.isAdmin
        ? <Approve id={params.cxmsPc} version={snapshot?.version??null}/>
        : <p role="alert">관리자 계정으로 로그인한 뒤 PC에서 갱신해 주세요.</p>;
    }
    // Reconciliation totals include business outside the partner list. Only admins need these.
    if(snapshot&&!auth.isAdmin)snapshot.report.checks=[];
    const selected=directory.some(p=>p.id===params.partner)?params.partner!:"";
    const initialCategory=params.business==="solution"?"솔루션":params.business==="maintenance"?"유지보수":params.business==="all"&&params.view!=="projects"?"전체 매출":"전체";
    const through=typeof params.through==="string"&&/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(params.through)?params.through:"";
    const month=typeof params.month==="string"&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(params.month)?params.month:"";
    const matches=selected&&params.sale&&params.project?snapshot?.report.rows.filter(r=>
      r.id===selected&&r.type==="매출"&&r.code===params.project&&r.ref===params.sale&&(!month||r.date.startsWith(month+"-"))):[];
    const target=matches?.length===1?{key:JSON.stringify([selected,matches[0].code]),ref:matches[0].ref}:undefined;
    return <Revenue target={target} month={month} through={through} key={(snapshot?.version??"empty")+selected+initialCategory+params.view+through+month+JSON.stringify(target)} initialCategory={initialCategory} tracking={params.view==="projects"} admin={auth.role==="admin"}
      directory={directory} snapshot={snapshot} selected={selected}/>;
  } catch {
    return <section role="alert" className="ui-card p-6">
      저장된 CXMS 실적을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.
    </section>;
  }
}
