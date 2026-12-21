import type { SupabaseClient } from "@supabase/supabase-js";
import { BASELINE_EXCLUDED_REASON } from "@/lib/imports/partner-contacts";
import type { ContactListView } from "@/lib/contacts/contact-views";
import {
  dedupePersonRows,
  mapContactToPersonRow,
  resolveContactPartner,
  type ContactListDbRow
} from "@/lib/contacts/map-contact-list-row";
import type { PersonContactRow } from "@/lib/contacts/person-groups";
import { normalizeCompanyName } from "@/lib/partner-match";
import { fixMissingLeadingZero, stripPhoneDigits } from "@/lib/contacts/phone-normalize";
import { fetchAllRows } from "@/lib/imports/fetch-all-rows";

/** 기본 목록은 페이지네이션 없이 전체 조회 */
export const CONTACTS_LIST_MAX = 5000;

export const CONTACT_LIST_SELECT =
  "id, partner_id, name, department, position, role_type, role_raw, email, phone, phone_display, phone_normalized, is_contract_contact, is_primary, review_required, review_reason, memo, created_at, is_active, in_current_full_db, partner:partners!partner_contacts_partner_id_fkey(company_name, external_no, region_group, region, deleted_at, is_active)";

export function normalizeContactsRoleFilter(role?: string | null): string {
  const normalized = (role ?? "").trim();
  return normalized || "all";
}

export type ContactsListQueryInput = {
  view: ContactListView;
  partnerId?: string;
  q?: string;
  role?: string;
  position?: string;
  regionGroup?: string;
  region?: string;
  bouncedContactIds?: string[];
  /** 회사명 검색으로 매칭된 partner_id (inner join 없이 or 조건에 사용) */
  companyMatchPartnerIds?: string[];
  /** 광역권/지역 필터로 매칭된 partner_id */
  partnerFilterIds?: string[];
};

export type ContactsListQueryResult = {
  rows: PersonContactRow[];
  total: number;
  error: string | null;
  usedFallbackQuery: boolean;
};

export type ContactsQuickStats = {
  activeCount: number;
  reviewCount: number;
  excludedCount: number;
  error: string | null;
};

function normalizePhoneSearchDigits(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || !/^[+\d\s().-]+$/.test(trimmed)) return null;

  let digits = stripPhoneDigits(trimmed);
  if (digits.startsWith("82") && digits.length >= 11) {
    digits = `0${digits.slice(2)}`;
  }
  digits = fixMissingLeadingZero(digits);

  return digits.length >= 4 ? digits : null;
}

function isMissingColumnError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("column") &&
    (lower.includes("does not exist") ||
      lower.includes("in_current_full_db") ||
      lower.includes("contact_source") ||
      lower.includes("merged_into_contact_id") ||
      lower.includes("merge_keep_separate"))
  );
}

export function buildContactsCountLabel(input: {
  total: number;
  view: ContactListView;
  q?: string;
  role?: string;
  position?: string;
  regionGroup?: string;
  region?: string;
  partnerId?: string;
}): string {
  const total = input.total.toLocaleString("ko-KR");
  const q = (input.q ?? "").trim();
  const role = normalizeContactsRoleFilter(input.role);
  const hasPartner = Boolean((input.partnerId ?? "").trim());
  const hasPosition = Boolean((input.position ?? "").trim());
  const hasRegionGroup = Boolean((input.regionGroup ?? "").trim());
  const hasRegion = Boolean((input.region ?? "").trim());
  const hasViewFilter = input.view !== "all";

  if (q) return `검색 결과 ${total}명`;
  if (
    role !== "all" ||
    hasPartner ||
    hasPosition ||
    hasRegionGroup ||
    hasRegion ||
    hasViewFilter
  ) {
    return `필터 결과 ${total}명`;
  }
  return `현재 전체DB 기준 ${total}명`;
}

function applyListFilters(query: any, input: ContactsListQueryInput, useBaselineColumns: boolean) {
  let filtered = query.is("deleted_at", null);

  if (useBaselineColumns) {
    filtered = filtered.is("merged_into_contact_id", null);
  }

  switch (input.view) {
    case "inactive":
      filtered = useBaselineColumns
        ? filtered.eq("is_active", false).eq("in_current_full_db", false)
        : filtered.eq("is_active", false);
      break;
    case "excluded":
      filtered = filtered.eq("review_reason", BASELINE_EXCLUDED_REASON);
      break;
    case "history_only":
      filtered = useBaselineColumns
        ? filtered.eq("in_current_full_db", false).eq("is_active", false)
        : filtered.eq("is_active", false);
      break;
    case "review":
      filtered = filtered.eq("review_required", true);
      break;
    case "bounced":
      filtered = filtered.eq("is_active", true);
      break;
    default:
      // New uploads and reviewed/reinstated people are active records too.
      // in_current_full_db only denotes the legacy baseline spreadsheet and
      // must not hide newly added Partner Connect contacts.
      filtered = filtered.eq("is_active", true);
  }

  if (input.partnerId) {
    filtered = filtered.eq("partner_id", input.partnerId);
  } else if (input.partnerFilterIds && input.partnerFilterIds.length > 0) {
    filtered = filtered.in("partner_id", input.partnerFilterIds);
  }

  const position = input.position?.trim();
  if (position) {
    filtered = filtered.eq("position", position);
  }

  const q = input.q?.trim();
  if (q) {
    const escaped = q.replace(/[%_,()]/g, "");
    const phoneDigits = normalizePhoneSearchDigits(q);
    const clauses = [
      `name.ilike.%${escaped}%`,
      `email.ilike.%${escaped}%`,
      `phone.ilike.%${escaped}%`,
      `phone_display.ilike.%${escaped}%`,
      `department.ilike.%${escaped}%`,
      `position.ilike.%${escaped}%`
    ];

    if (phoneDigits) {
      clauses.push(`phone_normalized.ilike.%${phoneDigits}%`);
    }

    if (input.companyMatchPartnerIds && input.companyMatchPartnerIds.length > 0) {
      clauses.push(`partner_id.in.(${input.companyMatchPartnerIds.join(",")})`);
    }
    filtered = filtered.or(clauses.join(","));
  }

  const role = normalizeContactsRoleFilter(input.role);
  if (role === "contract_contact") {
    filtered = filtered.eq("is_contract_contact", true);
  } else if (role !== "all") {
    filtered = filtered.eq("role_type", role);
  }

  if (input.view === "bounced") {
    if (input.bouncedContactIds && input.bouncedContactIds.length > 0) {
      filtered = filtered.in("id", input.bouncedContactIds);
    } else {
      filtered = filtered.or("review_reason.ilike.%반송%,review_reason.ilike.%발송%");
    }
  }

  return filtered;
}

async function resolvePartnerFilterIds(
  supabase: SupabaseClient,
  regionGroup?: string,
  region?: string
): Promise<string[]> {
  const normalizedRegionGroup = regionGroup?.trim() ?? "";
  const normalizedRegion = region?.trim() ?? "";
  if (!normalizedRegionGroup && !normalizedRegion) return [];

  const data = await fetchAllRows<{ id: string }>((from, to) => {
    let query = supabase
      .from("partners")
      .select("id")
      .is("deleted_at", null)
      .or("is_active.is.null,is_active.eq.true");
    if (normalizedRegionGroup) {
      query = query.eq("region_group", normalizedRegionGroup);
    }
    if (normalizedRegion) {
      query = query.eq("region", normalizedRegion);
    }
    return query.order("id", { ascending: true }).range(from, to);
  });
  return data.map((partner) => String(partner.id));
}

async function resolveCompanyMatchPartnerIds(
  supabase: SupabaseClient,
  q: string
): Promise<string[]> {
  const trimmed = q.trim();
  if (!trimmed) return [];

  const data = await fetchAllRows<{ id: string; company_name: string | null }>((from, to) =>
    supabase
      .from("partners")
      .select("id, company_name")
      .is("deleted_at", null)
      .order("id", { ascending: true })
      .range(from, to)
  );

  const needleRaw = trimmed.toLowerCase();
  const needleCompact = needleRaw.replace(/\s+/g, "");
  const needleNorm = normalizeCompanyName(trimmed) ?? needleCompact;

  return data
    .filter((partner) => {
      const name = String(partner.company_name ?? "");
      if (!name) return false;
      const lower = name.toLowerCase();
      if (lower.includes(needleRaw)) return true;
      if (lower.replace(/\s+/g, "").includes(needleCompact)) return true;
      const norm = normalizeCompanyName(name);
      return Boolean(norm && needleNorm && norm.includes(needleNorm));
    })
    .map((partner) => String(partner.id));
}

async function runListQuery(
  supabase: SupabaseClient,
  input: ContactsListQueryInput,
  useBaselineColumns: boolean
): Promise<ContactsListQueryResult> {
  if (input.view === "merge") {
    return {
      rows: [],
      total: 0,
      error: null,
      usedFallbackQuery: !useBaselineColumns
    };
  }

  const q = input.q?.trim();
  const [companyMatchPartnerIds, partnerFilterIds] = await Promise.all([
    q ? resolveCompanyMatchPartnerIds(supabase, q) : Promise.resolve([]),
    input.partnerId
      ? Promise.resolve([])
      : resolvePartnerFilterIds(supabase, input.regionGroup, input.region)
  ]);

  const hasRegionFilter = Boolean(input.regionGroup?.trim() || input.region?.trim());
  if (!input.partnerId && hasRegionFilter && partnerFilterIds.length === 0) {
    return {
      rows: [],
      total: 0,
      error: null,
      usedFallbackQuery: !useBaselineColumns
    };
  }

  const queryInput: ContactsListQueryInput = {
    ...input,
    companyMatchPartnerIds,
    partnerFilterIds
  };

  // PostgREST 1000행 제한을 페이지 조회로 넘기되 기존 상한(CONTACTS_LIST_MAX)은 유지
  const rawRows = await fetchAllRows<Record<string, unknown>>(
    (from, to) =>
      applyListFilters(
        supabase.from("partner_contacts").select(CONTACT_LIST_SELECT),
        queryInput,
        useBaselineColumns
      )
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to) as PromiseLike<{
          data: Record<string, unknown>[] | null;
          error: { message: string } | null;
        }>,
    1000,
    CONTACTS_LIST_MAX
  ) as unknown as ContactListDbRow[];
  let rows = rawRows
    .filter((row) => {
      const partner = resolveContactPartner(row);
      return Boolean(partner && !partner.deleted_at && partner.is_active !== false);
    })
    .map((row) => mapContactToPersonRow(row));

  if (input.view === "review") {
    rows = dedupePersonRows(rows);
  }

  return {
    rows,
    // Match the count to the visible list, excluding retired partners.
    total: rows.length,
    error: null,
    usedFallbackQuery: !useBaselineColumns
  };
}

export async function fetchContactsList(
  supabase: SupabaseClient,
  input: ContactsListQueryInput
): Promise<ContactsListQueryResult> {
  try {
    return await runListQuery(supabase, input, true);
  } catch (error) {
    const message = error instanceof Error ? error.message : "목록 조회 실패";
    if (!isMissingColumnError(message)) {
      return {
        rows: [],
        total: 0,
        error: message,
        usedFallbackQuery: false
      };
    }

    try {
      return await runListQuery(supabase, input, false);
    } catch (fallbackError) {
      return {
        rows: [],
        total: 0,
        error:
          fallbackError instanceof Error ? fallbackError.message : "목록 조회 실패 (fallback)",
        usedFallbackQuery: true
      };
    }
  }
}

export async function fetchContactsQuickStats(
  supabase: SupabaseClient
): Promise<ContactsQuickStats> {
  try {
    const [activeRes, reviewRes, excludedRes] = await Promise.all([
      supabase
        .from("partner_contacts")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true)
        .is("deleted_at", null)
        .is("merged_into_contact_id", null),
      supabase
        .from("partner_contacts")
        .select("id", { count: "exact", head: true })
        .eq("review_required", true)
        .is("deleted_at", null)
        .is("merged_into_contact_id", null),
      supabase
        .from("partner_contacts")
        .select("id", { count: "exact", head: true })
        .eq("review_reason", BASELINE_EXCLUDED_REASON)
        .is("deleted_at", null)
        .is("merged_into_contact_id", null)
    ]);

    if (activeRes.error) throw new Error(activeRes.error.message);
    if (reviewRes.error) throw new Error(reviewRes.error.message);
    if (excludedRes.error) throw new Error(excludedRes.error.message);

    return {
      activeCount: activeRes.count ?? 0,
      reviewCount: reviewRes.count ?? 0,
      excludedCount: excludedRes.count ?? 0,
      error: null
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "통계 조회 실패";
    if (!isMissingColumnError(message)) {
      return { activeCount: 0, reviewCount: 0, excludedCount: 0, error: message };
    }

    try {
      const activeRes = await supabase
        .from("partner_contacts")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true)
        .is("deleted_at", null);
      const reviewRes = await supabase
        .from("partner_contacts")
        .select("id", { count: "exact", head: true })
        .eq("review_required", true)
        .is("deleted_at", null);

      return {
        activeCount: activeRes.count ?? 0,
        reviewCount: reviewRes.count ?? 0,
        excludedCount: 0,
        error: activeRes.error?.message ?? reviewRes.error?.message ?? null
      };
    } catch (fallbackError) {
      return {
        activeCount: 0,
        reviewCount: 0,
        excludedCount: 0,
        error: fallbackError instanceof Error ? fallbackError.message : message
      };
    }
  }
}

export async function fetchBouncedContactIds(supabase: SupabaseClient): Promise<string[]> {
  const data = await fetchAllRows<{ contact_id: string }>((from, to) =>
    supabase
      .from("contact_emails")
      .select("contact_id")
      .or("is_bounced.eq.true,is_sendable.eq.false")
      .order("contact_id", { ascending: true })
      .range(from, to)
  ).catch(() => [] as { contact_id: string }[]);
  return [...new Set(data.map((row) => row.contact_id as string))];
}
