import { requireAdmin } from "@/lib/auth/require-admin";
import { publishReport } from "@/lib/cxms/publish";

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
  return publishReport(Buffer.from(await req.arrayBuffer()),req.headers.get("content-type")==="application/gzip",auth.userId,expected);
}
