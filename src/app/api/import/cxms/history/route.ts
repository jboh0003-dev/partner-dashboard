import { requireAdmin } from "@/lib/auth/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { listCxmsHistory } from "@/lib/cxms/storage";
import { revalidatePath } from "next/cache";

export const runtime="nodejs";
export const dynamic="force-dynamic";

function fail(status:number,message:string) {
  return Response.json({ok:false,message},{status,headers:{"Cache-Control":"private, no-store"}});
}

export async function GET() {
  const auth=await requireAdmin();
  if(!auth.ok || auth.role!=="admin") return fail(403,"관리자 계정으로 로그인해 주세요.");
  const history=await listCxmsHistory();
  return Response.json({ok:true,applied:history!==null,history:history??[]},
    {headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(req:Request) {
  const auth=await requireAdmin();
  if(!auth.ok || !auth.userId || auth.role!=="admin") return fail(403,"관리자 계정으로 로그인해 주세요.");
  if(req.headers.get("x-cxms-import")!=="1" || req.headers.get("sec-fetch-site")==="cross-site") {
    return fail(403,"파트너커넥트 매출분석에서 실행해 주세요.");
  }
  let id="",version:string|null=null;
  try {
    const body=await req.json();
    id=typeof body?.id==="string"?body.id:"";
    version=typeof body?.version==="string"?body.version:null;
  } catch { return fail(400,"요청 형식을 확인하세요."); }
  const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if(!uuid.test(id) || (version!==null && !uuid.test(version))) {
    return fail(400,"화면을 새로고침한 뒤 다시 시도하세요.");
  }
  const {data,error}=await createAdminClient().rpc("rollback_partner_cxms",{
    p_history_id:id,p_admin:auth.userId,p_expected:version
  });
  if(error) {
    if(error.message.includes("CXMS_CHANGED"))return fail(409,"현재 자료가 바뀌었습니다. 새로고침 후 다시 시도하세요.");
    if(error.message.includes("CXMS_HISTORY_NOT_FOUND"))return fail(404,"해당 이력을 찾을 수 없습니다.");
    if(error.message.includes("CXMS_ADMIN_ONLY"))return fail(403,"관리자 계정만 롤백할 수 있습니다.");
    if(/rollback_partner_cxms|partner_cxms_history|schema cache|does not exist/i.test(error.message)) {
      return fail(503,"동기화 이력 마이그레이션이 아직 적용되지 않았습니다.");
    }
    return fail(503,"롤백 결과를 확인하지 못했습니다. 새로고침해 수집 시각을 확인하세요.");
  }
  revalidatePath("/dashboard/revenue");
  return Response.json({ok:true,version:data},{headers:{"Cache-Control":"private, no-store"}});
}
