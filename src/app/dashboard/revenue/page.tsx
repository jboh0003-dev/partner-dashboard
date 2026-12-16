import { redirect } from "next/navigation";
import { getCachedViewerAuthContext } from "@/lib/auth/require-admin";
import { canViewRevenue, currentReport, partnerDirectory } from "./storage";
import Revenue from "./revenue";

export const dynamic = "force-dynamic";

export default async function RevenuePage({searchParams}:{searchParams:Promise<{partner?:string}>}) {
  const auth=await getCachedViewerAuthContext();
  if (!canViewRevenue(auth)) redirect("/dashboard");
  const params=await searchParams;
  try {
    const [directory,snapshot]=await Promise.all([partnerDirectory(),currentReport()]);
    // Reconciliation totals include business outside the partner list. Only admins need these.
    if (snapshot && !auth.isAdmin) snapshot.report.checks=[];
    const selected=directory.some(p=>p.id===params.partner)?params.partner!:"";
    return <Revenue key={(snapshot?.version??"empty")+selected} admin={auth.isAdmin}
      directory={directory} snapshot={snapshot} selected={selected}/>;
  } catch {
    return <section role="alert" className="ui-card p-6">
      저장된 CXMS 실적을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.
    </section>;
  }
}
