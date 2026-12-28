import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ViewerAuthContext } from "@/lib/auth/require-admin";
import {applyAttributionPolicy,type Snapshot,type Partner} from "./model";

export function canViewRevenue(auth:ViewerAuthContext) {
  const email = auth.user?.email?.trim().toLowerCase() ?? "";
  return !!auth.user?.id && (auth.role==="admin" ||
    (["user","viewer"].includes(auth.role??"") && email.endsWith("@okestro.com") &&
      !/^(guest|demo|test)\d*@/.test(email)));
}

// Call only after portal authorization. The table is never available to the browser.
export async function partnerDirectory():Promise<Partner[]> {
  const {data,error}=await createAdminClient().from("partners")
    .select("id,company_name").is("deleted_at",null).eq("is_active",true).order("company_name");
  if(error || !data?.length) throw Error("partner_directory_unavailable");
  return data.map(p=>({id:String(p.id),name:String(p.company_name)}));
}

export async function currentReport(adminId?:string,forDisplay=false,includeOwnerDetails=false): Promise<Snapshot|null> {
  const {data,error}=await createAdminClient().from("partner_cxms_current")
    .select("version_id,saved_at,saved_by,report").eq("singleton",true).maybeSingle();
  if(error) throw Error("cxms_read_failed");
  if(!data)return null;
  const report:Snapshot["report"]=data.report;
  if(forDisplay||!adminId)await applyDecisions(report);
  const owner=!!adminId&&data.saved_by===adminId;
  if(!owner)delete report.review;
  // Only the uploader needs a presence flag. The text is read on explicit project expansion.
  if((forDisplay&&!includeOwnerDetails)||!owner){
    for(const row of report.rows){
      delete row.hasRecord;
      if(owner&&row.detail&&Object.values(row.detail).some(v=>v?.trim()))row.hasRecord=true;
      delete row.detail;
    }
  }
  return {version:data.version_id,savedAt:data.saved_at,report};
}

import {reconcile,type Saved} from "./decisions";
export async function applyDecisions(report:Snapshot["report"]){
 const db=createAdminClient(),saved:Saved[]=[];
 for(let start=0;;start+=500){
   const {data,error}=await db.from("partner_cxms_decisions").select("sale_key,revision,decision,edited_at").order("sale_key").order("revision").range(start,start+499);
   if(error)throw Error("decision_read_failed");
   saved.push(...data);
   if(data.length<500)break;
 }
 const directory=await partnerDirectory();
 applyAttributionPolicy(report,directory);
 return reconcile(report,saved,new Set(directory.map(p=>p.id)));
}

export type CxmsHistoryEntry = {
  id:string; versionId:string; collectedAt:string; savedAt:string; archivedAt:string;
  orders:number|null; sales:number|null; approvedCount:number|null; approvedTotal:number|null;
};

// Returns null when the history migration has not been applied yet.
export async function listCxmsHistory():Promise<CxmsHistoryEntry[]|null> {
  const {data,error}=await createAdminClient().from("partner_cxms_history")
    .select("id,version_id,collected_at,saved_at,archived_at,orders,sales,approved_count,approved_total")
    .order("archived_at",{ascending:false}).limit(10);
  if(error)return null;
  return data.map(r=>({
    id:String(r.id),versionId:String(r.version_id),collectedAt:String(r.collected_at),
    savedAt:String(r.saved_at),archivedAt:String(r.archived_at),
    orders:r.orders==null?null:Number(r.orders),sales:r.sales==null?null:Number(r.sales),
    approvedCount:r.approved_count==null?null:Number(r.approved_count),
    approvedTotal:r.approved_total==null?null:Number(r.approved_total),
  }));
}

// Best-effort archive of the outgoing snapshot before publish replaces it.
// The publish RPC archives again (unique version_id), so this only matters
// as a safety net; any failure (e.g. migration not applied) is ignored so
// syncing never breaks.
export async function archiveCurrentSnapshot():Promise<void> {
  try {
    const db=createAdminClient();
    const {data}=await db.from("partner_cxms_current")
      .select("version_id,collected_at,saved_at,saved_by,report").eq("singleton",true).maybeSingle();
    if(!data)return;
    const report=data.report as Snapshot["report"];
    await db.from("partner_cxms_history").upsert({
      version_id:data.version_id,collected_at:data.collected_at,saved_at:data.saved_at,
      saved_by:data.saved_by,orders:report.orders??null,sales:report.sales??null,
      approved_count:report.checks?.[1]?.count??null,
      approved_total:report.checks?.[1]?.original??null,report,
    },{onConflict:"version_id",ignoreDuplicates:true});
  } catch { /* history is optional until the migration is applied */ }
}

