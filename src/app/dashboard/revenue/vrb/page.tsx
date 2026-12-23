import {requireAdmin} from "@/lib/auth/require-admin";
import {createAdminClient} from "@/lib/supabase/admin";
import {currentReport,partnerDirectory} from "@/lib/cxms/storage";
import {koreaDay} from "@/components/dashboard/revenue-series";
import {redirect} from "next/navigation";
import {Panel} from "./panel";
import {groupCxmsForVrb,readLinks,vrbCandidates,type CxmsGroup} from "./candidates";
export const dynamic="force-dynamic";
export const maxDuration=60;
export default async function Page(){
 const auth=await requireAdmin();
 if(!auth.ok||auth.role!=="admin"||!auth.userId)redirect("/dashboard");
 const {data,error}=await createAdminClient().from("partner_vrb_sync").select("records,synced_at,diagnostic,attempt_at").eq("owner_id",auth.userId).maybeSingle();
 if(error)return <p>VRB 저장소를 열 수 없습니다.</p>;
 let groups:CxmsGroup[]=[];
 if(data?.records?.rows?.length){
 const [snapshot,directory]=await Promise.all([currentReport(auth.userId,true),partnerDirectory()]);
 const names=new Map(directory.map(d=>[d.id,d.name])),today=koreaDay(new Date());
 groups=groupCxmsForVrb(snapshot?.report.rows||[],names,today);
 }
 return <Panel connected={!!data} diagnostic={data?.diagnostic||""} attempted={data?.attempt_at||""} rows={data?.records.rows||[]} fields={data?.records.fields||[]} time={data?.records?.rows?.length?data.synced_at:""} groups={groups} links={readLinks(data?.records)} candidates={vrbCandidates(data?.records.rows||[],groups,readLinks(data?.records))}/>;
}
