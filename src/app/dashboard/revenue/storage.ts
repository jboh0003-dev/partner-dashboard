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

export async function currentReport(adminId?:string): Promise<Snapshot|null> {
  const {data,error}=await createAdminClient().from("partner_cxms_current")
    .select("version_id,saved_at,saved_by,report").eq("singleton",true).maybeSingle();
  if(error) throw Error("cxms_read_failed");
  if(data&&(!adminId||data.saved_by!==adminId))delete data.report.review;
  return data ? {version:data.version_id,savedAt:data.saved_at,report:data.report} : null;
}
