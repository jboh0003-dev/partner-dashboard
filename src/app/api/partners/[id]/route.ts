import { publicErrorMessage } from "@/lib/api-error";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/require-admin";
import { collectFieldChanges, writePartnerChangeLogs } from "@/lib/partners/change-log";
import { resolvePartnerLocation } from "@/lib/partners/address-location";
import {
  buildPartnerGradeSavePayload,
  normalizePartnerGrade
} from "@/lib/partners/grade";
import { softDeletePartners, type PartnerDeleteMode } from "@/lib/partners/mutations";
import { normalizeOptionalText, validateContractDate } from "@/lib/partners/validators";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeBusinessNumber, normalizeCompanyName } from "@/lib/partner-match";
import { nullIfSentinel } from "@/lib/partners/sentinel";
import { fetchAllRows } from "@/lib/imports/fetch-all-rows";

const PartnerPatchSchema = z.object({
  company_name: z.string().trim().min(1, "회사명은 필수입니다."),
  external_no: z.string().nullable().optional(),
  contract_start_date: z.string().nullable().optional(),
  grade: z.string().nullable().optional(),
  grade_override: z.string().nullable().optional(),
  grade_raw: z.string().nullable().optional(),
  grade_change_raw: z.string().nullable().optional(),
  region_group: z.string().nullable().optional(),
  region: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  sales_owner: z.string().nullable().optional(),
  business_number: z.string().nullable().optional(),
  founded_date: z.string().nullable().optional(),
  credit_rating: z.string().nullable().optional(),
  revenue_2023: z.string().nullable().optional(),
  employee_count: z.string().nullable().optional(),
  engineer_count: z.string().nullable().optional(),
  dedicated_sales_count: z.string().nullable().optional(),
  dedicated_engineer_count: z.string().nullable().optional(),
  website: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  main_phone: z.string().nullable().optional(),
  memo: z.string().nullable().optional(),
  change_reason: z.string().nullable().optional()
});

const PARTNER_LOG_FIELDS = [
  "company_name",
  "external_no",
  "contract_start_date",
  "grade",
  "grade_override",
  "grade_raw",
  "grade_change_raw",
  "region_group",
  "region",
  "city",
  "sales_owner",
  "business_number",
  "founded_date",
  "credit_rating",
  "revenue_2023",
  "employee_count",
  "engineer_count",
  "dedicated_sales_count",
  "dedicated_engineer_count",
  "website",
  "address",
  "main_phone",
  "memo"
] as const;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  try {
    const { id } = await context.params;
    const body = PartnerPatchSchema.parse(await request.json());
    const contractDateCheck = validateContractDate(body.contract_start_date);
    if (!contractDateCheck.valid) {
      return NextResponse.json(
        { ok: false, message: contractDateCheck.message ?? "계약일자 형식 오류" },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();
    const { data: existing, error: fetchError } = await supabase
      .from("partners")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchError || !existing) {
      return NextResponse.json(
        { ok: false, message: fetchError?.message ?? "파트너를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    const gradeSave = buildPartnerGradeSavePayload(body.grade ?? body.grade_override);
    let gradeChangeRaw = normalizeOptionalText(body.grade_change_raw ?? body.grade_raw);

    // 대시보드에서 등급을 직접 선택한 경우, Excel change_raw가 다른 등급으로 덮어쓰지 않도록 정리
    if (gradeSave.grade) {
      const changeToken = normalizePartnerGrade(gradeChangeRaw);
      if (changeToken && changeToken !== gradeSave.grade) {
        gradeChangeRaw = null;
      }
    }

    const normalizedAddress = normalizeOptionalText(body.address);
    const location = resolvePartnerLocation({
      address: normalizedAddress,
      regionGroup: body.region_group ?? existing.region_group,
      region: body.region ?? existing.region,
      city: body.city ?? existing.city
    });

    // 중복 방지: 다른 활성 파트너와 회사명·사업자번호가 겹치면 차단.
    const businessNumber = normalizeBusinessNumber(body.business_number);
    if (businessNumber && businessNumber.length !== 10) {
      return NextResponse.json(
        { ok: false, message: "사업자번호는 숫자 10자리로 입력해 주세요." },
        { status: 400 }
      );
    }
    const others = await fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase.from("partners").select("id, company_name, business_number")
        .is("deleted_at", null).neq("id", id)
        .order("id", { ascending: true }).range(from, to) as PromiseLike<{
          data: Record<string, unknown>[] | null;
          error: { message: string } | null;
        }>
    ).catch(() => null);
    if (!others) {
      return NextResponse.json(
        { ok: false, message: "기존 파트너를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요." },
        { status: 500 }
      );
    }
    const nameKey = normalizeCompanyName(body.company_name);
    const duplicate = others.find(
      (row) =>
        (nameKey && normalizeCompanyName(String(row.company_name ?? "")) === nameKey) ||
        (businessNumber &&
          normalizeBusinessNumber(row.business_number as string | null) === businessNumber)
    );
    if (duplicate) {
      return NextResponse.json(
        { ok: false, message: `이미 등록된 파트너와 겹칩니다: ${String(duplicate.company_name ?? "")}` },
        { status: 409 }
      );
    }

    const payload = {
      company_name: body.company_name.trim(),
      external_no: normalizeOptionalText(body.external_no),
      contract_start_date: normalizeOptionalText(body.contract_start_date),
      grade: gradeSave.grade,
      grade_override: gradeSave.grade_override,
      grade_change_raw: gradeChangeRaw,
      grade_raw: gradeChangeRaw,
      region_group: normalizeOptionalText(location.regionGroup),
      region: normalizeOptionalText(location.region),
      city: normalizeOptionalText(location.city),
      sales_owner: normalizeOptionalText(body.sales_owner),
      business_number: normalizeBusinessNumber(body.business_number),
      founded_date: normalizeOptionalText(body.founded_date),
      credit_rating: nullIfSentinel(body.credit_rating),
      revenue_2023: nullIfSentinel(body.revenue_2023),
      employee_count: nullIfSentinel(body.employee_count),
      engineer_count: nullIfSentinel(body.engineer_count),
      dedicated_sales_count: nullIfSentinel(body.dedicated_sales_count),
      dedicated_engineer_count: nullIfSentinel(body.dedicated_engineer_count),
      website: normalizeOptionalText(body.website),
      address: normalizedAddress,
      main_phone: normalizeOptionalText(body.main_phone),
      memo: normalizeOptionalText(body.memo),
      updated_at: new Date().toISOString(),
      updated_by: auth.userId,
      edited_via_dashboard_at: new Date().toISOString()
    };

    const { data: updated, error: updateError } = await supabase
      .from("partners")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    if (updateError || !updated) {
      return NextResponse.json(
        { ok: false, message: updateError?.message ?? "업데이트 실패" },
        { status: 400 }
      );
    }

    const changes = collectFieldChanges(existing, { ...existing, ...payload, id }, [
      ...PARTNER_LOG_FIELDS
    ]).map((entry) => ({
      ...entry,
      reason: body.change_reason ?? null
    }));

    await writePartnerChangeLogs(supabase, id, auth.userId, changes);

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/partners");
    revalidatePath(`/dashboard/partners/${id}`);

    return NextResponse.json({ ok: true, partner: updated });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message: publicErrorMessage(error, "파트너 수정 실패")
      },
      { status: 400 }
    );
  }
}

const DeleteSchema = z.object({
  mode: z.enum(["partner_only", "deactivate_contacts", "delete_contacts"]).optional()
});

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  try {
    const { id } = await context.params;
    const json = await request.json().catch(() => ({}));
    const parsed = DeleteSchema.safeParse(json);
    const mode: PartnerDeleteMode = parsed.success
      ? (parsed.data.mode ?? "deactivate_contacts")
      : "deactivate_contacts";
    const supabase = createAdminClient();
    const result = await softDeletePartners(supabase, [id], auth.userId, mode);

    if (result.deletedCount === 0) {
      return NextResponse.json(
        { ok: false, message: result.errors[0] ?? "파트너를 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/partners");
    revalidatePath(`/dashboard/partners/${id}`);
    revalidatePath("/dashboard/contacts");

    return NextResponse.json({
      ok: true,
      contacts_affected: result.contactsAffected
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message: publicErrorMessage(error, "파트너 삭제 실패")
      },
      { status: 400 }
    );
  }
}
