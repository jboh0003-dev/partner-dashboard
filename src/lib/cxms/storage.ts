import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ViewerAuthContext } from "@/lib/auth/require-admin";
import type { Snapshot, Partner } from "./model";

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

export async function currentReport(adminId?:string,forDisplay=false): Promise<Snapshot|null> {
  const {data,error}=await createAdminClient().from("partner_cxms_current")
    .select("version_id,saved_at,saved_by,report").eq("singleton",true).maybeSingle();
  if(error) throw Error("cxms_read_failed");
  if(!data)return null;
  const report:Snapshot["report"]=data.report;
  if(forDisplay||!adminId)await applyDecisions(report);
  const owner=!!adminId&&data.saved_by===adminId;
  if(!owner)delete report.review;
  // Only the uploader needs a presence flag. The text is read on explicit project expansion.
  if(forDisplay||!owner){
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
 return reconcile(report,saved,saved.length?new Set((await partnerDirectory()).map(p=>p.id)):undefined);
}
