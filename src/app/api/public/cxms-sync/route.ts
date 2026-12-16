import {createAdminClient} from "@/lib/supabase/admin";
import {recoveryEnabled} from "@/lib/recovery/database";
import {bodyProof,hex64} from "@/lib/cxms/authorization";
import {publishReport} from "@/lib/cxms/publish";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=30;
const grants="partner_cxms_grants";
function respond(status:number) {
  return Response.json({ok:status===200},{status,headers:{"Cache-Control":"private, no-store"}});
}
function bearer(req:Request) {
  const value=req.headers.get("authorization")??"";
  return value.startsWith("Bearer ")&&hex64.test(value.slice(7))?value.slice(7):null;
}

// Readiness only. A polling token never authorizes a write or reveals report data.
export async function GET(req:Request) {
  if(recoveryEnabled())return respond(503);
  const proof=bearer(req);
  if(!proof)return respond(401);
  const {data,error}=await createAdminClient().from(grants).select("expires_at")
    .eq("proof",proof).gt("expires_at",new Date().toISOString()).maybeSingle();
  if(error)return respond(503);
  return respond(data?200:202);
}

export async function POST(req:Request) {
  if(recoveryEnabled())return respond(503);
  const secret=bearer(req);
  if(!secret)return respond(401);
  if(req.headers.get("content-type")!=="application/gzip")return respond(415);
  const bytes=Buffer.from(await req.arrayBuffer());
  if(!bytes.length||bytes.length>4_300_000)return respond(413);
  // Consume atomically, before decompressing, and recheck admin rights at publish time.
  const {data,error}=await createAdminClient().from(grants).delete()
    .eq("proof",bodyProof(secret,bytes)).gt("expires_at",new Date().toISOString())
    .select("admin_id,expected_version").maybeSingle();
  if(error)return respond(503);
  if(!data)return respond(403);
  return publishReport(bytes,true,data.admin_id,data.expected_version);
}
