import { NextResponse } from "next/server";
import { requireAdmin, forbiddenJson } from "@/lib/auth/require-admin";
import { unauthorizedJson } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDisplayPartnerGradeLabel } from "@/lib/partners/grade";
import { filterSamplePartners } from "@/lib/partners/sample-filter";
import { computeContractEndDate, parsePartnerContractGrade } from "@/lib/partner-application/contract-dates";
import { generatePartnerContractDocx } from "@/lib/partner-application/generate-contract";
import { renderPartnerContractPdf } from "@/lib/partner-application/generate-contract-pdf";
import { z } from "zod";

export const maxDuration = 120;
export const runtime = "nodejs";
const Body = z.object({
  grade: z.string(), format: z.literal("pdf"),
  contract_end_date: z.string().date().optional(),
  company_name_contract: z.string().min(1),
  ceo_name: z.string().min(1), business_number: z.string().min(1),
  contract_start_date: z.string().date()
});

// Public application portal remains closed. Only the explicitly enabled internal
// contract-export administrator may render an existing partner's stored contract.
export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.status === 401 ? unauthorizedJson(auth.message) : forbiddenJson(auth.message);
  if (!auth.userId) return unauthorizedJson("로그인이 필요합니다.");
  const db = createAdminClient();
  const {data:profile,error:profileError} = await db.from("profiles").select("contract_export_enabled").eq("id",auth.userId).maybeSingle();
  if (profileError || profile?.contract_export_enabled !== true) return forbiddenJson("계약현황 추출 권한이 없습니다.");
  try {
    const parsed = Body.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ok:false,message:"계약 정보가 올바르지 않습니다."},{status:400});
    const body = parsed.data;
    const {data,error} = await db.from("partners")
      .select("id,company_name,contract_display_name,ceo_name,business_number,grade,grade_override,grade_original,grade_change_raw,contract_start_date,contract_end_date,memo")
      .is("deleted_at",null).neq("is_active",false)
      .eq("business_number",body.business_number).eq("contract_start_date",body.contract_start_date);
    if(error) throw error;
    const matches = filterSamplePartners(data||[]).filter(p=>(p.contract_display_name?.trim()||p.company_name)===body.company_name_contract
      && p.ceo_name===body.ceo_name && parsePartnerContractGrade(getDisplayPartnerGradeLabel(p))===parsePartnerContractGrade(body.grade)
      && (p.contract_end_date||undefined)===body.contract_end_date);
    if(matches.length!==1) return NextResponse.json({ok:false,message:"저장된 파트너 계약 정보와 일치하지 않습니다. 목록을 갱신해 주세요."},{status:400});
    const p=matches[0], grade=parsePartnerContractGrade(getDisplayPartnerGradeLabel(p));
    if(!grade || !p.contract_start_date || !p.ceo_name || !p.business_number || p.business_number.replace(/\D/g,"").length!==10)
      return NextResponse.json({ok:false,message:"계약 정보가 부족합니다."},{status:400});
    const result=await generatePartnerContractDocx({
      grade, companyNameContract:p.contract_display_name?.trim()||p.company_name, ceoName:p.ceo_name,
      businessNumber:p.business_number, contractStartDate:p.contract_start_date,
      contractEndDate:p.contract_end_date||computeContractEndDate(p.contract_start_date)
    });
    if(!result.ok) return NextResponse.json(result,{status:400});
    const pdf=await renderPartnerContractPdf(result.buffer);
    const name=result.filename.replace(/\.docx$/,".pdf");
    return new NextResponse(new Uint8Array(pdf),{headers:{
      "Content-Type":"application/pdf","Content-Disposition":`attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control":"private, no-store","X-Contract-Storage":"none"
    }});
  } catch(error) {
    console.error("Internal contract PDF generation failed",error);
    return NextResponse.json({ok:false,message:"계약서 PDF 생성에 실패했습니다."},{status:500});
  }
}
