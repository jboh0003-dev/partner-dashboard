import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatedSection } from "@/components/common/animated-section";
import { Skeleton } from "@/components/common/skeleton";
import { DashboardQuickActions } from "@/components/dashboard/dashboard-quick-actions";
import { ExecutiveKpiGrid } from "@/components/dashboard/executive-kpi-grid";
import { PartnerCompositionSection } from "@/components/dashboard/partner-composition-section";
import { RevenueOverview } from "@/components/dashboard/revenue-overview";
import { prepareOverview } from "@/components/dashboard/revenue-series";
import { getCachedViewerAuthContext } from "@/lib/auth/require-admin";
import { canViewRevenue, currentReport, partnerDirectory } from "@/lib/cxms/storage";
import { fetchDashboardRuntimeStats } from "@/lib/data/dashboard-runtime";

export const dynamic = "force-dynamic";

async function RevenueSection(){
  const auth=await getCachedViewerAuthContext();
  if(!canViewRevenue(auth))return null;
  try{
    const [snapshot,directory]=await Promise.all([currentReport(),partnerDirectory()]);
    if(!snapshot)return <Link className="ui-card mb-4 block p-5" href="/dashboard/revenue">CXMS 매출 등록하기 →</Link>;
    const data=prepareOverview(snapshot.report.rows,directory,snapshot.report.time);
    return <RevenueOverview key={snapshot.version} data={data}/>;
  }catch{
    return <p className="ui-card mb-4 p-5 text-sm" role="status">매출을 불러오지 못했습니다. <Link className="font-bold text-blue-700" href="/dashboard/revenue">매출분석 열기 →</Link></p>;
  }
}
async function Operations(){
  const stats=await fetchDashboardRuntimeStats();
  return <AnimatedSection>
    <div className="grid items-stretch gap-4 2xl:grid-cols-[minmax(345px,.86fr)_minmax(0,1.6fr)]">
      <div className="grid min-w-0 [&>section]:h-full [&>section]:xl:grid-cols-4 [&>section]:2xl:grid-cols-2">
        <ExecutiveKpiGrid compact stats={stats} currentYear={new Date().getFullYear()}/>
      </div>
      <div className="min-w-0"><PartnerCompositionSection compact stats={stats}/></div>
    </div>
    <div className="mt-4"><DashboardQuickActions/></div>
  </AnimatedSection>;
}
export default function DashboardPage(){
  return <>
   <header className="relative mb-5 flex min-h-[78px] items-center overflow-hidden rounded-2xl bg-slate-950 px-6 py-4 shadow-sm">
    <Image src="/images/okestro-bg.jpg" alt="" fill priority sizes="100vw" className="object-cover"/>
    <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-900/70 to-blue-900/50"/>
    <h1 className="relative text-2xl font-bold tracking-tight text-white">OKESTRO Partner <span className="font-black italic text-sky-300">Connect</span></h1>
   </header>
   <Suspense fallback={<Skeleton className="mb-5 h-[500px] w-full rounded-2xl"/>}><RevenueSection/></Suspense>
   <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl"/>}><Operations/></Suspense>
  </>;
}
