import type { SupabaseClient } from "@supabase/supabase-js";
import { inferPartnerAddressLocation } from "@/lib/partners/address-location";
import { formatBusinessNumberDisplay } from "@/lib/partner-application/contract-dates";
import { normalizePhoneInput } from "@/lib/contacts/phone-normalize";
import { getDisplayPartnerGradeLabel } from "@/lib/partners/grade";
import { filterSamplePartners } from "@/lib/partners/sample-filter";
import type { Partner, PartnerContact } from "@/types/partner";
import { fetchAllRows } from "@/lib/imports/fetch-all-rows";
import { SENTINEL_VALUES } from "@/lib/partners/sentinel";

export const CONTRACT_STATUS_HEADERS = [
  "No",
  "계약일자",
  "회사명",
  "등급",
  "등급(변경)",
  "오케스트로 담당자",
  "사업자번호",
  "홈페이지",
  "대표이사",
  "광역권",
  "지역",
  "시군구",
  "주소",
  "계약 담당자이름",
  "직급",
  "연락처",
  "담당자 이메일",
  "경쟁 파트너 등록 현황\n(이노그리드,레드햇 확인)",
  "2023년 매출(억)",
  "직원수(명)",
  "신용등급\n(최신)",
  "영업인력(명)",
  "엔지니어인력(명)",
  "신용등급(CXMS)",
  "스캔본",
  "등록서류",
  "파트너십 추천인(유입경로)",
  "CXMS 등록",
  "주요내용",
  "임직원보안서약서(YYMMDD)",
  "보안서약서 제출자",
  "26년 3월",
  "26년2월",
  "26년1월",
  "25년11월",
  "25년9월",
  "25년8월",
  "25년2월",
  "25년1월",
  "파트너데이2025(부산)",
  "파트너데이2025(대전)",
  "플래티넘 간담회(251218)",
  "파트너데이2026"
] as const;

export type ContractStatusExportRow = {
  partnerId: string;
  companyName: string;
  externalNo: string;
  contractDate: string;
  grade: string;
  values: string[];
};

type AnyRow = Record<string, unknown>;

function clean(value: unknown): string {
  return String(value ?? "")
    .replace(/\t/g, " ")
    .replace(/\r?\n/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function first(...values: unknown[]): string {
  for (const value of values) {
    const text = clean(value);
    if (text && !SENTINEL_VALUES.has(text)) return text;
  }
  return "";
}

/** 인원수 칸: "(명)" 센티넬은 빈값, "10명"은 헤더 단위와 중복이라 숫자만 */
function countValue(...values: unknown[]): string {
  const text = first(...values);
  if (!text) return "";
  return text.replace(/\s*명$/, "").trim();
}

function formatPhone(value: string): string {
  if (!value) return "";
  return normalizePhoneInput(value)?.display_phone ?? value;
}

function formatDate(value: unknown): string {
  const raw = clean(value);
  if (!raw) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (match) return `${match[1]}.${match[2]}.${match[3]}`;
  return raw.replace(/-/g, ".");
}

function formatYyMmDd(value: unknown): string {
  const raw = clean(value);
  if (!raw) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!match) return "";
  return `${match[1].slice(2)}${match[2]}${match[3]}`;
}

/**
 * "2023년 매출(억)" 칸 변환. 단위가 적힌 값만 환산하고, 단위 없는 숫자는
 * 크기 추정 없이 억 단위 원문으로 본다(백만원 값을 억으로 오판하던 문제 방지).
 * 부호·소수는 보존한다. 센티넬("(억)", "-")은 빈값.
 */
export function revenueToEok(value: unknown): string {
  const raw = clean(value);
  if (!raw || SENTINEL_VALUES.has(raw)) return "";
  const match = raw.match(/([+-]?[\d,]+(?:\.\d+)?)\s*(억원|억|백만원|백만|천만원|천만|만원|만|원)?/);
  if (!match) return raw;
  const parsed = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(parsed)) return raw;
  const unit = match[2] ?? "";
  const divisor =
    unit.startsWith("억") ? 1
    : unit.startsWith("백만") ? 100
    : unit.startsWith("천만") ? 10
    : unit.startsWith("만") ? 10000
    : unit === "원" ? 100000000
    : 1;
  const eok = parsed / divisor;
  return String(Math.round(eok * 100) / 100);
}

function asRecord(value: unknown): AnyRow {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as AnyRow)
    : {};
}

function toExcelGradeLabel(value: unknown, companyName: string): string {
  const raw = clean(value);
  if (!raw) return "";
  const label = getDisplayPartnerGradeLabel({ company_name: companyName, grade: raw });
  const map: Record<string, string> = {
    Silver: "실버",
    Gold: "골드",
    Platinum: "플래티넘",
    "Service Partner": "서비스 파트너"
  };
  return map[label] ?? label;
}

function chooseContact(
  partner: AnyRow,
  contacts: PartnerContact[],
  application: AnyRow | null
): { name: string; position: string; phone: string; email: string } {
  const explicitName = clean(partner.contract_contact_name);
  const matchedByName = explicitName
    ? contacts.find((contact) => clean(contact.name) === explicitName)
    : null;
  const contact =
    matchedByName ??
    contacts.find((row) => row.is_contract_contact && row.is_active !== false && !row.deleted_at) ??
    contacts.find((row) => row.is_primary && row.is_active !== false && !row.deleted_at) ??
    contacts.find((row) => row.is_active !== false && !row.deleted_at) ??
    null;

  return {
    name: first(explicitName, contact?.name, application?.contact_name),
    position: first(contact?.position, application?.contact_position),
    phone: first(partner.contract_contact_phone, contact?.phone, application?.contact_phone),
    email: first(partner.contract_contact_email, contact?.email, application?.contact_email)
  };
}

function applicationCompany(application: AnyRow | null): AnyRow {
  const form = asRecord(application?.form_payload);
  return asRecord(form.company);
}

function applicationMajorDetails(application: AnyRow | null): string {
  if (!application) return "";
  const form = asRecord(application.form_payload);
  const strategy = first(application.sales_strategy, form.sales_strategy);
  const customers = Array.isArray(form.customers) ? form.customers : [];
  const customerSummary = customers
    .map((row) => {
      const item = asRecord(row);
      const name = clean(item.customer_name);
      const status = clean(item.proposal_status);
      if (!name) return "";
      return status ? `${name}(${status})` : name;
    })
    .filter(Boolean)
    .slice(0, 4)
    .join(", ");
  return [customerSummary, strategy].filter(Boolean).join(" / ");
}

function trainingValue(
  monthlyMap: Map<string, { attended: boolean; rawValue: string }>,
  partnerId: string,
  year: number,
  month: number
): string {
  const item = monthlyMap.get(`${partnerId}:${year}-${month}`);
  if (!item) return "";
  return item.rawValue || (item.attended ? "O" : "");
}

export async function fetchContractStatusExportIndexRows(
  supabase: SupabaseClient
): Promise<ContractStatusExportRow[]> {
  const data = await fetchAllRows<Record<string, unknown>>((from, to) =>
    supabase
      .from("partners")
      .select("id, external_no, company_name, contract_start_date, grade, grade_override, grade_original, grade_change_raw, deleted_at, is_active")
      .is("deleted_at", null)
      .or("is_active.is.null,is_active.eq.true")
      .order("id", { ascending: true })
      .range(from, to) as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: { message: string } | null;
      }>
  );

  const partners = filterSamplePartners(data as unknown as Partner[]);
  return partners
    .map((partner) => ({
      partnerId: partner.id,
      companyName: clean(partner.company_name),
      externalNo: clean(partner.external_no),
      contractDate: formatDate(partner.contract_start_date),
      grade: toExcelGradeLabel(
        first(partner.grade_override, partner.grade_change_raw, partner.grade, partner.grade_original),
        clean(partner.company_name)
      ),
      values: []
    }))
    .sort((a, b) => {
      const aNo = Number(a.externalNo.replace(/\D/g, "")) || 0;
      const bNo = Number(b.externalNo.replace(/\D/g, "")) || 0;
      return bNo - aNo || a.companyName.localeCompare(b.companyName, "ko");
    });
}

export async function fetchContractStatusExportRows(
  supabase: SupabaseClient,
  partnerId?: string
): Promise<ContractStatusExportRow[]> {
  const partnerData = await fetchAllRows<Record<string, unknown>>(
    (from, to) => {
      let partnerQuery = supabase
        .from("partners")
        .select(
          "id, external_no, company_name, business_number, grade, grade_override, grade_original, grade_change_raw, ceo_name, address, website, contract_start_date, sales_owner, okestro_owner, contract_contact_name, contract_contact_phone, contract_contact_email, revenue_2023, employee_count, credit_rating, region_group, region, city, memo, dedicated_sales_count, dedicated_engineer_count, deleted_at, is_active"
        )
        .is("deleted_at", null)
        .or("is_active.is.null,is_active.eq.true");
      if (partnerId) {
        partnerQuery = partnerQuery.eq("id", partnerId);
      }
      return partnerQuery.order("id", { ascending: true }).range(from, to) as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: { message: string } | null;
      }>;
    },
    1000,
    partnerId ? 1 : undefined
  );

  const partners = filterSamplePartners(partnerData as unknown as Partner[]);
  const partnerIds = partners.map((partner) => partner.id);
  if (partnerIds.length === 0) return [];

  const [contactsData, applicationsData, documentsData, monthlyData] = await Promise.all([
    fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase
        .from("partner_contacts")
        .select(
          "id, partner_id, name, department, position, email, phone, is_primary, is_contract_contact, is_active, deleted_at, created_at"
        )
        .in("partner_id", partnerIds)
        .is("deleted_at", null)
        .order("id", { ascending: true })
        .range(from, to) as PromiseLike<{
          data: Record<string, unknown>[] | null;
          error: { message: string } | null;
        }>
    ),
    fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase
        .from("partner_applications")
        .select(
          "id, approved_partner_id, contact_name, contact_position, contact_phone, contact_email, business_registration_number, representative_name, address, website, credit_grade, revenue, total_employees, dedicated_sales_count, dedicated_technical_count, sales_strategy, form_payload, updated_at"
        )
        .not("approved_partner_id", "is", null)
        .order("updated_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to) as PromiseLike<{
          data: Record<string, unknown>[] | null;
          error: { message: string } | null;
        }>
    ),
    fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase
        .from("partner_documents")
        .select("id, partner_id, document_type, received_date, created_at, is_active, deleted_at")
        .in("partner_id", partnerIds)
        .is("deleted_at", null)
        .order("id", { ascending: true })
        .range(from, to) as PromiseLike<{
          data: Record<string, unknown>[] | null;
          error: { message: string } | null;
        }>
    ),
    fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase
        .from("training_attendance")
        .select("id, partner_id, attended, raw_value, training:trainings(training_year, training_month, start_date)")
        .in("partner_id", partnerIds)
        .is("deleted_at", null)
        .order("id", { ascending: true })
        .range(from, to) as PromiseLike<{
          data: Record<string, unknown>[] | null;
          error: { message: string } | null;
        }>
    )
  ]);

  const contactsByPartner = new Map<string, PartnerContact[]>();
  for (const raw of contactsData) {
    const contact = raw as unknown as PartnerContact;
    const list = contactsByPartner.get(contact.partner_id) ?? [];
    list.push(contact);
    contactsByPartner.set(contact.partner_id, list);
  }

  const applicationsByPartner = new Map<string, AnyRow>();
  for (const raw of applicationsData) {
    const row = raw as AnyRow;
    const partnerId = clean(row.approved_partner_id);
    if (partnerId && !applicationsByPartner.has(partnerId)) {
      applicationsByPartner.set(partnerId, row);
    }
  }

  const docsByPartner = new Map<
    string,
    { contract: boolean; registration: boolean; businessRegistration: boolean; securityDate: string }
  >();
  for (const raw of documentsData) {
    const row = raw as AnyRow;
    if (row.is_active === false) continue;
    const partnerId = clean(row.partner_id);
    if (!partnerId) continue;
    const current = docsByPartner.get(partnerId) ?? {
      contract: false,
      registration: false,
      businessRegistration: false,
      securityDate: ""
    };
    const type = clean(row.document_type);
    if (type === "partner_contract" || type === "platinum_agreement") {
      current.contract = true;
    }
    if (type === "business_registration") {
      current.businessRegistration = true;
    }
    if (
      type === "partner_application" ||
      type === "business_registration" ||
      type === "company_profile" ||
      type === "credit_rating"
    ) {
      current.registration = true;
    }
    if (type === "security_commitment") {
      const date = first(row.received_date, row.created_at);
      if (date && (!current.securityDate || date > current.securityDate)) {
        current.securityDate = date;
      }
    }
    docsByPartner.set(partnerId, current);
  }

  const monthlyMap = new Map<string, { attended: boolean; rawValue: string }>();
  for (const raw of monthlyData) {
    const row = raw as AnyRow;
    const partnerId = clean(row.partner_id);
    const trainingRaw = row.training;
    const training = Array.isArray(trainingRaw)
      ? asRecord(trainingRaw[0])
      : asRecord(trainingRaw);
    const startDate = clean(training.start_date);
    const year =
      Number(training.training_year) ||
      Number(startDate.match(/^(\d{4})/)?.[1] ?? NaN);
    const month =
      Number(training.training_month) ||
      Number(startDate.match(/^\d{4}-(\d{2})/)?.[1] ?? NaN);

    if (!partnerId || !Number.isFinite(year) || !Number.isFinite(month)) continue;

    const key = `${partnerId}:${year}-${month}`;
    const existing = monthlyMap.get(key);
    const rawValue = clean(row.raw_value);
    const attended = row.attended === true;

    if (!existing) {
      monthlyMap.set(key, { attended, rawValue });
      continue;
    }

    monthlyMap.set(key, {
      attended: existing.attended || attended,
      rawValue: existing.rawValue || rawValue
    });
  }

  const rows = partners.map((partner) => {
    const p = partner as unknown as AnyRow;
    const partnerId = partner.id;
    const application = applicationsByPartner.get(partnerId) ?? null;
    const appCompany = applicationCompany(application);
    const contacts = contactsByPartner.get(partnerId) ?? [];
    const contact = chooseContact(p, contacts, application);
    const address = first(p.address, application?.address, appCompany.address);
    const inferred = inferPartnerAddressLocation(address);
    const companyName = clean(p.company_name);
    const originalGrade = toExcelGradeLabel(first(p.grade_original, p.grade), companyName);
    const effectiveGrade = toExcelGradeLabel(
      first(p.grade_override, p.grade_change_raw, p.grade, p.grade_original),
      companyName
    );
    const gradeChange = first(p.grade_change_raw, effectiveGrade, originalGrade);
    const docs = docsByPartner.get(partnerId) ?? {
      contract: false,
      registration: false,
      businessRegistration: false,
      securityDate: ""
    };

    const values = [
      clean(p.external_no),
      formatDate(p.contract_start_date),
      companyName,
      originalGrade || effectiveGrade,
      gradeChange,
      first(p.okestro_owner, p.sales_owner),
      formatBusinessNumberDisplay(first(p.business_number, application?.business_registration_number, appCompany.business_registration_number)),
      first(p.website, application?.website, appCompany.website),
      first(p.ceo_name, application?.representative_name, appCompany.representative_name),
      first(p.region_group, inferred.regionGroup),
      first(p.region, inferred.region),
      first(p.city, inferred.city),
      address,
      contact.name,
      contact.position,
      formatPhone(contact.phone),
      contact.email,
      "",
      // 헤더가 "2023년 매출"이라 최근 신청서 매출(application.revenue)은 연도가 달라 넣지 않는다.
      revenueToEok(first(p.revenue_2023)),
      countValue(p.employee_count, application?.total_employees, appCompany.total_employees),
      first(p.credit_rating, application?.credit_grade, appCompany.credit_grade),
      countValue(p.dedicated_sales_count, application?.dedicated_sales_count, appCompany.dedicated_sales_count),
      countValue(p.dedicated_engineer_count, application?.dedicated_technical_count, appCompany.dedicated_technical_count),
      "", // X: 신용등급(CXMS) — 별도 확인된 값만 기입
      docs.contract ? "완료" : "",
      docs.registration ? "O" : "",
      "",
      [
        docs.businessRegistration ? "사업자등록증" : "",
        docs.contract ? "파트너계약서" : ""
      ]
        .filter(Boolean)
        .join("/"),
      first(p.memo, applicationMajorDetails(application)),
      formatYyMmDd(docs.securityDate),
      "",
      trainingValue(monthlyMap, partnerId, 2026, 3),
      trainingValue(monthlyMap, partnerId, 2026, 2),
      trainingValue(monthlyMap, partnerId, 2026, 1),
      trainingValue(monthlyMap, partnerId, 2025, 11),
      trainingValue(monthlyMap, partnerId, 2025, 9),
      trainingValue(monthlyMap, partnerId, 2025, 8),
      trainingValue(monthlyMap, partnerId, 2025, 2),
      trainingValue(monthlyMap, partnerId, 2025, 1),
      "",
      "",
      "",
      ""
    ].map(clean);

    if (values.length !== CONTRACT_STATUS_HEADERS.length) {
      throw new Error("계약현황 추출 열 개수가 원본 엑셀과 일치하지 않습니다.");
    }

    return {
      partnerId,
      companyName,
      externalNo: clean(p.external_no),
      contractDate: formatDate(p.contract_start_date),
      grade: effectiveGrade,
      values
    };
  });

  rows.sort((a, b) => {
    const aNo = Number(a.externalNo.replace(/\D/g, "")) || 0;
    const bNo = Number(b.externalNo.replace(/\D/g, "")) || 0;
    return bNo - aNo || a.companyName.localeCompare(b.companyName, "ko");
  });

  return rows;
}
