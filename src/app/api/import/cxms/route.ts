import { gunzipSync } from "node:zlib";
import { isDeepStrictEqual } from "node:util";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentReport, partnerDirectory } from "@/app/dashboard/revenue/storage";
import { parseCXMS } from "@/app/dashboard/revenue/model";
import { projectExport } from "@/app/dashboard/revenue/source";

export const runtime="nodejs";
export const maxDuration=30;

function fail(status:number,message:string) {
  return Response.json({ok:false,message},{status,headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(req:Request) {
  const auth=await requireAdmin();
  if(!auth.ok || !auth.userId || auth.role!=="admin") {
    return fail(!auth.ok?auth.status:403,"관리자 계정으로 로그인해 주세요.");
  }
  if(req.headers.get("x-cxms-import")!=="1" || req.headers.get("sec-fetch-site")==="cross-site") {
    return fail(403,"파트너커넥트 매출분석에서 저장해 주세요.");
  }
  const expected=req.headers.get("x-cxms-version")||null;
  if(expected&&!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(expected)) {
    return fail(400,"화면을 새로고침한 뒤 다시 시도하세요.");
  }
  let raw:string;
  try {
    const input=Buffer.from(await req.arrayBuffer());
    if(!input.length || input.length>4_300_000) return fail(413,"파일 전송 크기를 확인하세요.");
    const bytes=req.headers.get("content-type")==="application/gzip"
      ?gunzipSync(input,{maxOutputLength:32*1024*1024}):input;
    raw=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  } catch { return fail(400,"전송된 파일이 불완전합니다. 원본을 다시 선택하세요."); }

  try {
    const directory=await partnerDirectory();
    let report:ReturnType<typeof parseCXMS>;
    try {
      const source=projectExport(raw);
      if(Date.parse(source.time)>Date.now()+15*60*1000) return fail(422,"추출 시각이 현재보다 늦습니다. PC의 시계를 확인하세요.");
      report=parseCXMS(JSON.stringify(source),directory);
    } catch(e) {
      return fail(422,e instanceof Error && !(e instanceof TypeError)?e.message:"CXMS 추출 형식을 확인하세요.");
    }
    if(report.checks.some(c=>!c.included || c.inside===null && c.missing===c.count)) {
      return fail(422,"파트너 수주 또는 결재완료 매출이 비어 있습니다. 기존 자료는 유지했습니다.");
    }
    const db=createAdminClient();
    const {data:version,error}=await db.rpc("publish_partner_cxms",{
      p_report:report,p_admin:auth.userId,p_expected:expected
    });
    if(error) {
      if(error.message.includes("CXMS_OLDER"))return fail(409,"이미 더 최신 자료가 저장되어 있습니다.");
      if(error.message.includes("CXMS_CHANGED"))return fail(409,"다른 버전이 저장되어 있습니다. 새로고침 후 최신 파일을 선택하세요.");
      if(error.message.includes("CXMS_ADMIN_ONLY"))return fail(403,"관리자 계정만 저장할 수 있습니다.");
      return fail(503,"DB 저장 결과를 확인하지 못했습니다. 새로고침해 수집 시각을 확인하세요.");
    }
    const saved=await currentReport();
    if(!saved || saved.version!==version || !isDeepStrictEqual(saved.report,JSON.parse(JSON.stringify(report)))) {
      return fail(409,"저장 후 읽은 자료가 일치하지 않습니다. 새로고침해 수집 시각을 확인하세요.");
    }
    revalidatePath("/dashboard/revenue");
    return Response.json({ok:true,version,unchanged:expected===version},
      {headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return fail(503,"서버에 연결하지 못했습니다. 새로고침해 마지막 수집 시각을 확인하세요.");
  }
}
