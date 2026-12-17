import {applyDecisions} from "@/app/dashboard/revenue/storage";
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
  await applyDecisions(data.report);
  const rows=(data.report.rows as Item[]).filter(r=>r.code===body.code&&r.id===body.partner);
  const scoped=body.ref!==undefined||body.order!==undefined;
  if(scoped){
    if(typeof body.ref!=="string"||!body.ref||body.ref.length>1024||typeof body.order!=="string"||body.order.length>256)return reply(400);
    const match=rows.filter(r=>r.type==="매출"&&r.ref===body.ref&&(r.order||"")===body.order);
    if(match.length!==1)return reply(404);
  }
  const records=rows.filter(r=>r.detail&&(!scoped||r.type==="영업기회"||
    (r.type==="수주"&&body.order&&r.order===body.order)||
    (r.type==="매출"&&r.ref===body.ref&&(r.order||"")===body.order)))
    .map(r=>({...r.detail,kind:r.type,ref:r.ref,date:r.date}));
  return reply(200,{records});
}
