import {requireAdmin} from "@/lib/auth/require-admin";
import {createAdminClient} from "@/lib/supabase/admin";
import type {Item} from "@/app/dashboard/revenue/model";

export const dynamic="force-dynamic";
function reply(status:number,value:object={}){
  return Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
  const auth=await requireAdmin();
  if(!auth.ok||auth.role!=="admin"||!auth.userId||req.headers.get("x-cxms-project")!=="1"
    ||req.headers.get("sec-fetch-site")==="cross-site")return reply(403);
  const body=await req.json().catch(()=>null);
  if(!body||![body.version,body.partner,body.code].every(x=>typeof x==="string"&&x.length>0&&x.length<=256))return reply(400);
  const {data,error}=await createAdminClient().from("partner_cxms_current")
    .select("version_id,report").eq("singleton",true).eq("saved_by",auth.userId).maybeSingle();
  if(error)return reply(503);
  if(!data)return reply(403);
  if(data.version_id!==body.version)return reply(409);
  const records=(data.report.rows as Item[]).filter(r=>r.code===body.code&&r.id===body.partner&&r.detail)
    .map(r=>r.detail);
  return reply(200,{records});
}
