import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { requireAdmin } from "@/lib/auth/require-admin";
import { fetchAllRows } from "@/lib/imports/fetch-all-rows";
import { normalizeBusinessNumber, normalizeCompanyName } from "@/lib/partner-match";
import { createAdminClient } from "@/lib/supabase/admin";
import { SubmitButton } from "./submit-button";

async function createPartner(formData: FormData) {
  "use server";

  const auth = await requireAdmin();
  if (!auth.ok) throw new Error("관리자 권한이 필요합니다.");
  const supabase = createAdminClient();

  const payload = {
    company_name: String(formData.get("company_name") ?? "").trim(),
    // 사업자번호는 하이픈 없이 숫자만 저장하고 비교도 숫자 기준으로 한다.
    business_number: normalizeBusinessNumber(String(formData.get("business_number") ?? "")),
    grade: String(formData.get("grade") ?? "silver"),
    status: String(formData.get("status") ?? "active"),
    ceo_name: String(formData.get("ceo_name") ?? "").trim() || null,
    address: String(formData.get("address") ?? "").trim() || null,
    main_phone: String(formData.get("main_phone") ?? "").trim() || null,
    website: String(formData.get("website") ?? "").trim() || null,
    sales_owner: String(formData.get("sales_owner") ?? "").trim() || null,
    memo: String(formData.get("memo") ?? "").trim() || null
  };

  if (!payload.company_name) {
    throw new Error("파트너사명은 필수입니다.");
  }
  if (payload.business_number && payload.business_number.length !== 10) {
    throw new Error("사업자번호는 숫자 10자리로 입력해 주세요.");
  }

  const existing = await fetchAllRows<Record<string, unknown>>((from, to) =>
    supabase.from("partners").select("id, company_name, business_number")
      .is("deleted_at", null).order("id", { ascending: true }).range(from, to) as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: { message: string } | null;
      }>
  ).catch(() => null);
  if (!existing) throw new Error("기존 파트너를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  const nameKey = normalizeCompanyName(payload.company_name);
  const duplicate = existing.find(
    (row) =>
      (nameKey && normalizeCompanyName(String(row.company_name ?? "")) === nameKey) ||
      (payload.business_number &&
        normalizeBusinessNumber(row.business_number as string | null) === payload.business_number)
  );
  if (duplicate) {
    throw new Error(
      `이미 등록된 파트너입니다: ${String(duplicate.company_name ?? "")}. 기존 파트너에서 수정해 주세요.`
    );
  }

  const { data, error } = await supabase.from("partners").insert(payload).select("id").single();

  if (error) {
    throw new Error("파트너를 저장하지 못했습니다. 입력값을 확인해 주세요.");
  }

  redirect(`/dashboard/partners/${data.id}`);
}

export default function NewPartnerPage() {
  return (
    <>
      <PageHeader title="파트너 수동 등록" description="파트너사 기본정보를 신규 등록합니다." />

      <form action={createPartner} className="max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="grid grid-cols-2 gap-4">
          <Field label="파트너사명" name="company_name" required />
          <Field label="사업자번호" name="business_number" />
          <Field label="대표자" name="ceo_name" />
          <Field label="대표전화" name="main_phone" />
          <Field label="주소" name="address" className="col-span-2" />
          <Field label="웹사이트" name="website" />
          <Field label="영업담당자" name="sales_owner" />

          <div>
            <label className="text-sm font-medium text-slate-700">등급</label>
            <select name="grade" defaultValue="silver" className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
              <option value="silver">Silver</option>
              <option value="gold">Gold</option>
              <option value="platinum">Platinum</option>
              <option value="strategic">Strategic</option>
              <option value="none">미지정</option>
            </select>
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">상태</label>
            <select name="status" defaultValue="active" className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
              <option value="active">활동중</option>
              <option value="inactive">미활동</option>
              <option value="pending">검토중</option>
              <option value="expired">계약종료</option>
              <option value="blocked">관리제외</option>
            </select>
          </div>

          <div className="col-span-2">
            <label className="text-sm font-medium text-slate-700">메모</label>
            <textarea name="memo" rows={5} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm" />
          </div>
        </div>

        <div className="mt-6 flex justify-end">
<SubmitButton />
        </div>
      </form>
    </>
  );
}

function Field({
  label,
  name,
  required,
  className
}: {
  label: string;
  name: string;
  required?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="text-sm font-medium text-slate-700">{label}</label>
      <input
        name={name}
        required={required}
        className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm outline-none focus:border-blue-600"
      />
    </div>
  );
}
