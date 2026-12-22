import "server-only";
import { gunzipSync } from "node:zlib";
import { isDeepStrictEqual } from "node:util";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { archiveCurrentSnapshot, currentReport, partnerDirectory } from "@/lib/cxms/storage";
import { parseCXMS } from "@/lib/cxms/model";
import { projectExport } from "@/lib/cxms/source";

function fail(status:number,message:string) {
  return Response.json({ok:false,message},{status,headers:{"Cache-Control":"private, no-store"}});
}

export async function publishReport(input:Buffer,compressed:boolean,adminId:string,expected:string|null) {
  let raw:string;
  try {
    if(!input.length || input.length>4_300_000) return fail(413,"파일 전송 크기를 확인하세요.");
    const bytes=compressed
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
    if(!report.checks[1].count||report.checks[1].missing===report.checks[1].count) {
      return fail(422,"결재완료 매출 금액이 비어 있습니다. 기존 자료는 유지했습니다.");
    }
    const db=createAdminClient();
    await archiveCurrentSnapshot();
    const {data:version,error}=await db.rpc("publish_partner_cxms",{
      p_report:report,p_admin:adminId,p_expected:expected
    });
    if(error) {
      if(error.message.includes("CXMS_OLDER"))return fail(409,"이미 더 최신 자료가 저장되어 있습니다.");
      if(error.message.includes("CXMS_CHANGED"))return fail(409,"다른 버전이 저장되어 있습니다. 새로고침 후 최신 파일을 선택하세요.");
      if(error.message.includes("CXMS_ADMIN_ONLY"))return fail(403,"관리자 계정만 저장할 수 있습니다.");
      return fail(503,"DB 저장 결과를 확인하지 못했습니다. 새로고침해 수집 시각을 확인하세요.");
    }
    const saved=await currentReport(adminId);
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
