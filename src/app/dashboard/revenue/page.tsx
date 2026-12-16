import { redirect } from "next/navigation";
import { getCachedViewerAuthContext } from "@/lib/auth/require-admin";
import { fetchPerformanceOpportunities } from "@/lib/data/partner-performance";
import { createClient } from "@/lib/supabase/server";
import Revenue from "./revenue";
import { type Item, yearOf } from "./model";

export const dynamic = "force-dynamic";

export default async function RevenuePage({searchParams}:{searchParams:Promise<{partner?:string}>}) {
  const auth=await getCachedViewerAuthContext();
  if(!auth.devBypass && (!auth.user || !["admin","viewer","user"].includes(auth.role||""))) redirect("/dashboard");
  const db=await createClient();
  const [partners,feed,params]=await Promise.all([
    db.from("partners").select("id,company_name").is("deleted_at",null).eq("is_active",true).order("company_name"),
    fetchPerformanceOpportunities(),searchParams
  ]);
  if(partners.error) return <p>파트너 목록을 불러오지 못했습니다.</p>;
  const directory=(partners.data??[]).map(p=>({id:String(p.id),name:String(p.company_name)}));
  const rows:Item[]=[];
  for(const r of feed.opportunities){
    if(!r.is_partner_deal||!r.is_product_revenue||!r.matched_partner_id||r.match_status!=="matched")continue;
    rows.push({id:r.matched_partner_id,code:r.project_code,name:r.project_name||"",client:r.customer_name||"",
      type:"영업기회",year:yearOf(r.expected_win_year),date:r.expected_win_quarter||"",stage:r.win_probability_label||r.win_status||"미입력",
      amount:r.product_amount_million,cb:(r.product_contrabass||0)+(r.product_contrabass_hci||0)+(r.product_contrabass_legato||0),
      viola:r.product_viola||0,cmp:r.product_cmp||0,ref:r.project_code});
  }
  return <Revenue viewer={auth.user?.id??"dev"} key={params.partner||"all"} directory={directory} initial={rows} stamp={feed.snapshot?.snapshot_date||"자료 없음"} selected={params.partner||""}/>;
}
