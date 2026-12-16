import {requireAdmin} from "@/lib/auth/require-admin";
import {createAdminClient} from "@/lib/supabase/admin";
import {grantProof,hex64} from "@/lib/cxms/authorization";

export const runtime="nodejs";
export const dynamic="force-dynamic";
function result(status:number,message:string) {
  return Response.json({ok:status===200,message},{status,headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request) {
  const auth=await requireAdmin();
  if(!auth.ok||!auth.userId||auth.role!=="admin")return result(403,"관리자 로그인이 필요합니다.");
  if(req.headers.get("x-cxms-import")!=="1" || req.headers.get("sec-fetch-site")==="cross-site")
    return result(403,"매출분석 화면에서 승인하세요.");
  const data=await req.json().catch(()=>null);
  if(typeof data?.id!=="string" || !hex64.test(data.id) || typeof data.pin!=="string" || !/^\d{6}$/.test(data.pin))
    return result(400,"PC에 표시된 숫자 6자리를 확인하세요.");
  const db=createAdminClient();
  const current=await db.from("partner_cxms_current").select("version_id").eq("singleton",true).maybeSingle();
  if(current.error)return result(503,"현재 자료를 확인하지 못했습니다.");
  const expected=current.data?.version_id??null;
  if(expected!==data.version)return result(409,"저장된 자료가 변경되었습니다. 화면을 새로고침하세요.");
  const grants="partner_cxms_grants";
  const cleanup=await db.from(grants).delete().lt("expires_at",new Date().toISOString());
  if(cleanup.error)return result(503,"전송 승인을 준비하지 못했습니다.");
  const proof=grantProof(data.id,data.pin);
  const {error}=await db.from(grants).insert({proof,admin_id:auth.userId,expected_version:expected});
  if(error && error.code!=="23505")return result(503,"전송 승인을 저장하지 못했습니다.");
  return result(200,"PC에서 전송을 기다립니다.");
}

export async function GET() {
  const auth=await requireAdmin();
  if(!auth.ok||auth.role!=="admin")return result(403,"관리자 로그인이 필요합니다.");
  const {data,error}=await createAdminClient().from("partner_cxms_current")
    .select("version_id").eq("singleton",true).maybeSingle();
  if(error)return result(503,"저장 여부를 확인하지 못했습니다.");
  return Response.json({version:data?.version_id??null},{headers:{"Cache-Control":"private, no-store"}});
}
