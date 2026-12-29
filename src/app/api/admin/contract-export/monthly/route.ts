import { NextResponse } from "next/server";
import { requireAdmin, forbiddenJson } from "@/lib/auth/require-admin";
import { unauthorizedJson } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { filterSamplePartners } from "@/lib/partners/sample-filter";
import { getDisplayPartnerGradeLabel } from "@/lib/partners/grade";
import { parsePartnerContractGrade } from "@/lib/partner-application/contract-dates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const APPLICATION_TYPES = new Set(["partner_application", "business_registration", "company_profile", "business_plan", "bank_account", "credit_rating"]);
const REQUIRED = ["partner_application", "business_registration", "credit_rating", "bank_account", "company_profile"];
const LABEL: Record<string,string> = {
  partner_application: "신청서", business_registration: "사업자등록증", company_profile: "회사소개서",
  business_plan: "사업계획서", bank_account: "통장사본", credit_rating: "신용평가서"
};
type Doc = {
  id: string; partner_id: string; document_type: string | null; original_filename: string | null;
  file_name: string | null; file_ext: string | null; file_size: number | null; contract_date: string | null;
  storage_path: string | null; file_path: string | null; document_status: string | null;
  review_status: string | null; match_status: string | null; is_primary: boolean | null;
  is_active: boolean | null; is_duplicate: boolean | null;
};
function kind(d: Doc) {
  if (d.document_type === "other" && /신용|credit/i.test(d.original_filename || d.file_name || "")) return "credit_rating";
  return d.document_type || "";
}
function file(d: Doc) {
  return { id: d.id, name: d.original_filename || d.file_name || ("문서." + (d.file_ext || "pdf")), size: d.file_size || 0, type: kind(d) };
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.status === 401 ? unauthorizedJson(auth.message) : forbiddenJson(auth.message);
  if (!auth.userId) return unauthorizedJson("로그인이 필요합니다.");
  const db = createAdminClient();
  const { data: profile, error: profileError } = await db.from("profiles")
    .select("contract_export_enabled").eq("id", auth.userId).maybeSingle();
  if (profileError || profile?.contract_export_enabled !== true) return forbiddenJson("계약현황 추출 권한이 없습니다.");
  const month = new URL(request.url).searchParams.get("month") || "";
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))
    return NextResponse.json({ ok: false, message: "계약월을 선택해 주세요." }, { status: 400 });
  const [year, m] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, m, 1)).toISOString().slice(0,10);
  try {
    const { data, error } = await db.from("partners")
      .select("id, external_no, company_name, contract_display_name, ceo_name, business_number, grade, grade_override, grade_original, grade_change_raw, contract_start_date, contract_end_date, memo")
      .is("deleted_at", null).neq("is_active", false)
      .gte("contract_start_date", month + "-01").lt("contract_start_date", next)
      .order("contract_start_date").order("external_no").limit(1000);
    if (error) throw error;
    const partners = filterSamplePartners(data || []);
    if (!partners.length) return NextResponse.json({ ok: true, rows: [] }, {headers:{"Cache-Control":"private, no-store"}});
    const docs: Doc[] = [];
    const ids = partners.map(p=>p.id);
    for (let i=0; i<ids.length; i+=30) {
      for (let offset=0;;offset+=500) {
        const result = await db.from("partner_documents")
          .select("id,partner_id,document_type,original_filename,file_name,file_ext,file_size,contract_date,storage_path,file_path,document_status,review_status,match_status,is_primary,is_active,is_duplicate")
          .in("partner_id", ids.slice(i,i+30)).is("deleted_at",null)
          .order("created_at",{ascending:false}).order("id").range(offset,offset+499);
        if (result.error) throw result.error;
        const chunk = (result.data || []) as Doc[];
        docs.push(...chunk);
        if (chunk.length<500) break;
      }
    }
    const rows = partners.map(p=>{
      const current = docs.filter(d=>d.partner_id===p.id && d.is_primary===true && d.is_active!==false && !d.is_duplicate
        && d.document_status!=="archived" && !["excluded","skipped","needs_review"].includes(d.review_status||"")
        && (d.review_status==="manually_confirmed" || !["unmatched","needs_review"].includes(d.match_status||""))
        && Boolean(d.storage_path || d.file_path));
      const application = current.filter(d=>APPLICATION_TYPES.has(kind(d))).map(file);
      const missing = REQUIRED.filter(t=>!application.some(d=>d.type===t)).map(t=>LABEL[t]);
      const date = p.contract_start_date || "";
      // Undated or historical contracts are never silently reused for the new contract month.
      const stored = current.filter(d=>["partner_contract","contract"].includes(kind(d)) && d.contract_date===date).slice(0,1).map(file);
      const extras = current.filter(d=>kind(d)==="platinum_agreement" && d.contract_date===date).map(file);
      const grade = getDisplayPartnerGradeLabel(p);
      const generate = stored.length ? null : {
        format:"pdf", company_name_contract: p.contract_display_name?.trim() || p.company_name,
        ceo_name:p.ceo_name || "", business_number:p.business_number || "", grade,
        contract_start_date:date, contract_end_date:p.contract_end_date || undefined
      };
      const canGenerate = !!generate && Boolean(parsePartnerContractGrade(grade) && generate.company_name_contract
        && generate.ceo_name.trim() && generate.business_number.replace(/\D/g,"").length===10 && date);
      return { id:p.id, name:p.company_name, date, grade, application, missing, hasApplication: application.some(d=>d.type==="partner_application"),
        contract:[...stored,...extras], generate:canGenerate?generate:null,
        contractReady:stored.length>0 || canGenerate };
    });
    return NextResponse.json({ok:true,rows},{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) {
    console.error("Monthly contract package list failed",error);
    return NextResponse.json({ok:false,message:"월별 서류를 조회하지 못했습니다."},{status:500});
  }
}
