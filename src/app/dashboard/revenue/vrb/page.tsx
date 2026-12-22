import {requireAdmin} from "@/lib/auth/require-admin";
import {createAdminClient} from "@/lib/supabase/admin";
import {currentReport,partnerDirectory} from "@/lib/cxms/storage";
import {koreaDay} from "@/components/dashboard/revenue-series";
import {redirect} from "next/navigation";
import {Panel} from "./panel";
import {readLinks,vrbCandidates,type CxmsGroup} from "./candidates";
export const dynamic="force-dynamic";
export const maxDuration=60;
export default async function Page(){
 const auth=await requireAdmin();
 if(!auth.ok||auth.role!=="admin"||!auth.userId)redirect("/dashboard");
 const {data,error}=await createAdminClient().from("partner_vrb_sync").select("records,synced_at,diagnostic,attempt_at").eq("owner_id",auth.userId).maybeSingle();
 if(error)return <p>VRB 저장소를 열 수 없습니다.</p>;
 const groups=new Map<string,CxmsGroup>();
 if(data?.records?.rows?.length){
 const [snapshot,directory]=await Promise.all([currentReport(auth.userId,true),partnerDirectory()]);
 const names=new Map(directory.map(d=>[d.id,d.name])),today=koreaDay(new Date());
 for(const r of snapshot?.report.rows||[]){
 if(!r.code||r.type==="수주"||r.type==="매출"&&(!r.date||r.date>today||r.stage!=="결재완료"))continue;
 const g=groups.get(r.code)??{code:r.code,name:r.name,client:r.client,names:[] as string[],expected:null,sales:null}; if(!g.name)g.name=r.name; if(!g.client)g.client=r.client;
 const n=names.get(r.id);if(n&&!g.names.includes(n))g.names.push(n);
 if(r.type==="영업기회")g.expected=r.amount;
 if(r.type==="매출"&&r.amount!=null)g.sales=(g.sales??0)+r.amount;
 groups.set(r.code,g);
 }
 }
 return <Panel connected={!!data} diagnostic={data?.diagnostic||""} attempted={data?.attempt_at||""} rows={data?.records.rows||[]} fields={data?.records.fields||[]} time={data?.records?.rows?.length?data.synced_at:""} groups={[...groups.values()]} links={readLinks(data?.records)} candidates={vrbCandidates(data?.records.rows||[],[...groups.values()],readLinks(data?.records))}/>;
}
