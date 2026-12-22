/**
 * 구 실적 스냅샷 읽기 전용 데이터 계층.
 * 금액 정본은 CXMS 기반 매출분석(/dashboard/revenue)이다.
 * 이 모듈은 파트너 상세와 Partner Agent가 과거 엑셀 스냅샷을 참고 조회할 때만 쓰며,
 * 새 구 실적 업로드·매칭으로 금액을 갱신하지 않는다. 테이블 데이터는 삭제하지 않는다.
 */
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { isFy26, isRegisteredYear2026 } from "@/lib/performance/format";
import { isExpectedWinPartnerPipeline } from "@/lib/performance/expected-win";
import { buildWinProbabilityBucketStats } from "@/lib/performance/win-probability-buckets";
import { needsPerformanceReview } from "@/lib/performance/match-status";
import type {
  ExecutivePerformanceStats,
  PartnerPerformanceSnapshot,
  PartnerPipelineOpportunity,
  PartnerRevenueRecord
} from "@/types/partner-performance";

function mapSnapshot(row: Record<string, unknown>): PartnerPerformanceSnapshot {
  return {
    id: String(row.id),
    snapshot_date: String(row.snapshot_date),
    snapshot_label: String(row.snapshot_label),
    source_file_name: String(row.source_file_name),
    total_pipeline_amount_million: Number(row.total_pipeline_amount_million ?? 0),
    total_pipeline_count: Number(row.total_pipeline_count ?? 0),
    partner_pipeline_amount_million: Number(row.partner_pipeline_amount_million ?? 0),
    partner_pipeline_count: Number(row.partner_pipeline_count ?? 0),
    new_total_pipeline_amount_million: Number(row.new_total_pipeline_amount_million ?? 0),
    new_total_pipeline_count: Number(row.new_total_pipeline_count ?? 0),
    new_partner_pipeline_amount_million: Number(row.new_partner_pipeline_amount_million ?? 0),
    new_partner_pipeline_count: Number(row.new_partner_pipeline_count ?? 0),
    is_current: row.is_current != null ? Boolean(row.is_current) : undefined,
    uploaded_at: row.uploaded_at ? String(row.uploaded_at) : null,
    uploaded_by: row.uploaded_by ? String(row.uploaded_by) : null,
    version: row.version != null ? Number(row.version) : undefined,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at)
  };
}

function mapOpportunity(row: Record<string, unknown>): PartnerPipelineOpportunity {
  return {
    id: String(row.id),
    snapshot_id: String(row.snapshot_id),
    snapshot_date: String(row.snapshot_date),
    project_code: String(row.project_code),
    customer_name: row.customer_name ? String(row.customer_name) : null,
    project_name: row.project_name ? String(row.project_name) : null,
    project_registered_year: row.project_registered_year ? String(row.project_registered_year) : null,
    sales_owner: row.sales_owner ? String(row.sales_owner) : null,
    division: row.division ? String(row.division) : null,
    company: row.company ? String(row.company) : null,
    org_path: row.org_path ? String(row.org_path) : null,
    expected_win_year: row.expected_win_year ? String(row.expected_win_year) : null,
    expected_win_quarter: row.expected_win_quarter ? String(row.expected_win_quarter) : null,
    expected_win_month: row.expected_win_month ? String(row.expected_win_month) : null,
    importance: row.importance ? String(row.importance) : null,
    rfp_reflection: row.rfp_reflection ? String(row.rfp_reflection) : null,
    win_probability_label: row.win_probability_label ? String(row.win_probability_label) : null,
    win_probability_value: row.win_probability_value != null ? Number(row.win_probability_value) : null,
    win_status: row.win_status ? String(row.win_status) : null,
    execution_status: row.execution_status ? String(row.execution_status) : null,
    participation_type: row.participation_type ? String(row.participation_type) : null,
    contract_owner: row.contract_owner ? String(row.contract_owner) : null,
    expected_contract_partner: row.expected_contract_partner
      ? String(row.expected_contract_partner)
      : null,
    is_partner_deal: Boolean(row.is_partner_deal),
    partner_grade: row.partner_grade ? String(row.partner_grade) : null,
    partner_name: row.partner_name ? String(row.partner_name) : null,
    raw_partner_name: row.raw_partner_name ? String(row.raw_partner_name) : null,
    matched_partner_id: row.matched_partner_id ? String(row.matched_partner_id) : null,
    matched_partner_name: row.matched_partner_name ? String(row.matched_partner_name) : null,
    match_status: row.match_status ? String(row.match_status) : null,
    match_reason: row.match_reason ? String(row.match_reason) : null,
    review_memo: row.review_memo ? String(row.review_memo) : null,
    is_product_revenue: Boolean(row.is_product_revenue),
    contract_type: row.contract_type ? String(row.contract_type) : null,
    product_amount_million:
      row.product_amount_million != null ? Number(row.product_amount_million) : null,
    service_amount_million:
      row.service_amount_million != null ? Number(row.service_amount_million) : null,
    maintenance_amount_million:
      row.maintenance_amount_million != null ? Number(row.maintenance_amount_million) : null,
    total_amount_million:
      row.total_amount_million != null ? Number(row.total_amount_million) : null,
    product_contrabass: row.product_contrabass != null ? Number(row.product_contrabass) : null,
    product_contrabass_hci:
      row.product_contrabass_hci != null ? Number(row.product_contrabass_hci) : null,
    product_contrabass_legato:
      row.product_contrabass_legato != null ? Number(row.product_contrabass_legato) : null,
    product_viola: row.product_viola != null ? Number(row.product_viola) : null,
    product_cmp: row.product_cmp != null ? Number(row.product_cmp) : null,
    product_trombone: row.product_trombone != null ? Number(row.product_trombone) : null,
    product_trumpet: row.product_trumpet != null ? Number(row.product_trumpet) : null,
    product_symphony_ai:
      row.product_symphony_ai != null ? Number(row.product_symphony_ai) : null,
    product_tuba: row.product_tuba != null ? Number(row.product_tuba) : null,
    product_gaidsp: row.product_gaidsp != null ? Number(row.product_gaidsp) : null,
    raw_json: (row.raw_json as Record<string, unknown> | null) ?? null
  };
}

function aggregateByPartner(
  rows: PartnerPipelineOpportunity[],
  filter: (row: PartnerPipelineOpportunity) => boolean
) {
  const map = new Map<
    string,
    {
      partner_name: string;
      matched_partner_id: string | null;
      partner_grade: string | null;
      amount: number;
      codes: Set<string>;
      customers: Set<string>;
      projects: Set<string>;
    }
  >();

  for (const row of rows) {
    if (!filter(row) || !row.partner_name?.trim()) continue;
    const key = row.matched_partner_id ?? row.partner_name.trim();
    const entry = map.get(key) ?? {
      partner_name: row.partner_name.trim(),
      matched_partner_id: row.matched_partner_id,
      partner_grade: row.partner_grade,
      amount: 0,
      codes: new Set<string>(),
      customers: new Set<string>(),
      projects: new Set<string>()
    };
    entry.amount += row.product_amount_million ?? 0;
    if (row.project_code) entry.codes.add(row.project_code);
    if (row.customer_name) entry.customers.add(row.customer_name);
    if (row.project_name) entry.projects.add(row.project_name);
    if (!entry.partner_grade && row.partner_grade) entry.partner_grade = row.partner_grade;
    map.set(key, entry);
  }

  return Array.from(map.values())
    .map((entry) => ({
      partner_name: entry.partner_name,
      matched_partner_id: entry.matched_partner_id,
      partner_grade: entry.partner_grade,
      amount_million: Math.round(entry.amount),
      project_count: entry.codes.size,
      top_customers: Array.from(entry.customers).slice(0, 3),
      top_projects: Array.from(entry.projects).slice(0, 3)
    }))
    .sort((a, b) => b.amount_million - a.amount_million);
}

function aggregateBreakdown(
  rows: PartnerPipelineOpportunity[],
  keyFn: (row: PartnerPipelineOpportunity) => string | null
) {
  const map = new Map<string, { amount: number; count: number; codes: Set<string> }>();
  for (const row of rows) {
    if (!row.is_product_revenue || !row.is_partner_deal) continue;
    const key = keyFn(row)?.trim() || "미정";
    const entry = map.get(key) ?? { amount: 0, count: 0, codes: new Set<string>() };
    entry.amount += row.product_amount_million ?? 0;
    if (row.project_code) entry.codes.add(row.project_code);
    map.set(key, entry);
  }
  return Array.from(map.entries())
    .map(([label, entry]) => ({
      label,
      amount_million: Math.round(entry.amount),
      count: entry.codes.size
    }))
    .sort((a, b) => b.amount_million - a.amount_million);
}

function isWinForecastPipelineRow(row: PartnerPipelineOpportunity): boolean {
  return row.is_product_revenue && row.is_partner_deal && isFy26(row.expected_win_year);
}

function isNewRegPipelineRow(row: PartnerPipelineOpportunity): boolean {
  return (
    row.is_product_revenue &&
    row.is_partner_deal &&
    isRegisteredYear2026(row.project_registered_year)
  );
}

function uniqueCountAndAmount(rows: PartnerPipelineOpportunity[]): { count: number; amount: number } {
  const codes = new Set<string>();
  let amount = 0;
  for (const row of rows) {
    if (row.project_code) codes.add(row.project_code);
    amount += row.product_amount_million ?? 0;
  }
  return { count: codes.size, amount: Math.round(amount * 1000) / 1000 };
}

async function fetchSnapshotOpportunityRows(
  supabase: ReturnType<typeof createAdminClient>,
  snapshotId: string,
  columns: string
): Promise<Record<string, unknown>[]> {
  const pageSize = 1000;
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("partner_pipeline_opportunities")
      .select(columns)
      .eq("snapshot_id", snapshotId)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) break;
    const batch = (data ?? []) as unknown as Record<string, unknown>[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return rows;
}

const SNAPSHOT_SELECT =
  "id, snapshot_date, snapshot_label, source_file_name, total_pipeline_amount_million, total_pipeline_count, partner_pipeline_amount_million, partner_pipeline_count, new_total_pipeline_amount_million, new_total_pipeline_count, new_partner_pipeline_amount_million, new_partner_pipeline_count, is_current, uploaded_at, uploaded_by, version, created_at, updated_at";

const OPPORTUNITY_EXEC_SELECT =
  "id, snapshot_id, snapshot_date, project_code, customer_name, project_name, project_registered_year, division, expected_win_year, win_probability_label, win_probability_value, is_partner_deal, partner_grade, partner_name, raw_partner_name, matched_partner_id, matched_partner_name, match_status, is_product_revenue, product_amount_million";

const REVENUE_EXEC_SELECT =
  "id, partner_name, matched_partner_id, partner_grade, match_status, product_revenue_million, project_count, revenue_year";

export async function fetchSnapshotTimeline(limit = 50): Promise<PartnerPerformanceSnapshot[]> {
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("partner_performance_snapshots")
    .select(SNAPSHOT_SELECT)
    .order("snapshot_date", { ascending: true })
    .order("uploaded_at", { ascending: true })
    .limit(limit);
  return (data ?? []).map((row) => mapSnapshot(row as Record<string, unknown>));
}

export async function fetchCurrentSnapshot(): Promise<PartnerPerformanceSnapshot | null> {
  const supabase = createAdminClient();

  const { data: current } = await supabase
    .from("partner_performance_snapshots")
    .select(SNAPSHOT_SELECT)
    .eq("is_current", true)
    .maybeSingle();

  if (current) {
    return mapSnapshot(current as Record<string, unknown>);
  }

  const { data: latest } = await supabase
    .from("partner_performance_snapshots")
    .select(SNAPSHOT_SELECT)
    .order("snapshot_date", { ascending: false })
    .order("uploaded_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return latest ? mapSnapshot(latest as Record<string, unknown>) : null;
}

/** @deprecated fetchSnapshotTimeline / fetchCurrentSnapshot 사용 권장 */
export async function fetchLatestSnapshots(limit = 12): Promise<PartnerPerformanceSnapshot[]> {
  return fetchSnapshotTimeline(limit);
}

export const fetchExecutivePerformanceStats = unstable_cache(
  async (): Promise<ExecutivePerformanceStats> => {
  const supabase = createAdminClient();
  // timeline 한 번으로 current/previous 결정 (중복 select 제거)
  const timeline = await fetchSnapshotTimeline(50);
  const latest =
    timeline.find((row) => row.is_current) ?? timeline.at(-1) ?? null;
  const latestIndex = latest ? timeline.findIndex((row) => row.id === latest.id) : -1;
  const previous =
    latestIndex > 0 ? timeline[latestIndex - 1]! : timeline.length > 1 ? timeline.at(-2)! : null;

  if (!latest) {
    return {
      latest_snapshot: null,
      previous_snapshot: null,
      snapshot_trend: [],
      all_opportunity_amount_million: 0,
      all_opportunity_count: 0,
      expected_win_amount_million: 0,
      expected_win_count: 0,
      all_opportunity_top10: [],
      expected_win_top10: [],
      win_forecast_top10: [],
      new_reg_top10: [],
      revenue_top10: [],
      revenue_summary: {
        total_million: 0,
        total_project_count: 0,
        top_partner_name: null,
        top_partner_million: 0,
        top_partner_project_count: 0,
        has_data: false
      },
      win_probability_breakdown: [],
      division_breakdown: [],
      grade_breakdown: [],
      review_count: 0,
      unmatched_partner_count: 0
    };
  }

  const [opportunityRows, { data: revenueRows }] = await Promise.all([
    fetchSnapshotOpportunityRows(supabase, latest.id, OPPORTUNITY_EXEC_SELECT),
    supabase
      .from("partner_revenue_records")
      .select(REVENUE_EXEC_SELECT)
      .eq("revenue_year", 2025)
      .order("product_revenue_million", { ascending: false })
      .limit(200)
  ]);

  const rows = opportunityRows.map((row) => mapOpportunity(row));

  const newFilter = isNewRegPipelineRow;

  const matchedRevenueRecords = (revenueRows ?? []).filter((row) => {
    const record = row as PartnerRevenueRecord;
    return Boolean(record.matched_partner_id) && record.match_status === "matched";
  });

  const revenueAggregates = matchedRevenueRecords.reduce<
    Map<
      string,
      {
        partner_name: string;
        matched_partner_id: string;
        partner_grade: string | null;
        amount: number;
        count: number;
      }
    >
  >((map, row) => {
    const record = row as PartnerRevenueRecord;
    const partnerId = record.matched_partner_id!;
    const entry = map.get(partnerId) ?? {
      partner_name: record.partner_name,
      matched_partner_id: partnerId,
      partner_grade: record.partner_grade,
      amount: 0,
      count: 0
    };
    entry.amount += Number(record.product_revenue_million ?? 0);
    entry.count += Number(record.project_count ?? 0);
    if (!entry.partner_grade && record.partner_grade) entry.partner_grade = record.partner_grade;
    map.set(partnerId, entry);
    return map;
  }, new Map());

  const revenue_top10 = Array.from(revenueAggregates.values())
    .map((row) => ({
      partner_name: row.partner_name,
      matched_partner_id: row.matched_partner_id,
      partner_grade: row.partner_grade,
      product_revenue_million: Math.round(row.amount),
      project_count: row.count
    }))
    .sort((a, b) => b.product_revenue_million - a.product_revenue_million)
    .slice(0, 10);

  const revenue_summary = (() => {
    const totals = Array.from(revenueAggregates.values());
    const total_million = Math.round(totals.reduce((sum, row) => sum + row.amount, 0));
    const total_project_count = totals.reduce((sum, row) => sum + row.count, 0);
    const top = revenue_top10[0];
    return {
      total_million,
      total_project_count,
      top_partner_name: top?.partner_name ?? null,
      top_partner_million: top?.product_revenue_million ?? 0,
      top_partner_project_count: top?.project_count ?? 0,
      has_data: totals.length > 0
    };
  })();

  const partnerDealRows = rows.filter((row) => row.is_partner_deal && row.is_product_revenue);
  const allOpportunityRows = rows.filter(isWinForecastPipelineRow);
  const expectedWinRows = rows.filter(isExpectedWinPartnerPipeline);
  const allOpportunityStats = uniqueCountAndAmount(allOpportunityRows);
  const expectedWinStats = uniqueCountAndAmount(expectedWinRows);
  const all_opportunity_top10 = aggregateByPartner(rows, isWinForecastPipelineRow).slice(0, 10);
  const expected_win_top10 = aggregateByPartner(rows, isExpectedWinPartnerPipeline).slice(0, 10);

  const unmatched_partner_count = new Set(
    partnerDealRows
      .filter(needsPerformanceReview)
      .map((r) => r.raw_partner_name ?? r.partner_name ?? r.id)
  ).size;

  return {
    latest_snapshot: latest,
    previous_snapshot: previous,
    snapshot_trend: timeline.map((snapshot) => ({
      snapshot_label: snapshot.snapshot_label,
      snapshot_date: snapshot.snapshot_date,
      partner_pipeline_amount_million: snapshot.partner_pipeline_amount_million ?? 0,
      partner_pipeline_count: snapshot.partner_pipeline_count ?? 0,
      new_partner_pipeline_amount_million: snapshot.new_partner_pipeline_amount_million ?? 0,
      new_partner_pipeline_count: snapshot.new_partner_pipeline_count ?? 0
    })),
    all_opportunity_amount_million: allOpportunityStats.amount,
    all_opportunity_count: allOpportunityStats.count,
    expected_win_amount_million: expectedWinStats.amount,
    expected_win_count: expectedWinStats.count,
    all_opportunity_top10,
    expected_win_top10,
    win_forecast_top10: expected_win_top10,
    new_reg_top10: aggregateByPartner(rows, newFilter).slice(0, 10),
    revenue_top10,
    revenue_summary,
    win_probability_breakdown: buildWinProbabilityBucketStats(allOpportunityRows),
    division_breakdown: aggregateBreakdown(
      allOpportunityRows,
      (row) => row.division
    ),
    grade_breakdown: aggregateBreakdown(
      allOpportunityRows,
      (row) => row.partner_grade
    ),
    review_count: partnerDealRows.filter(needsPerformanceReview).length,
    unmatched_partner_count
  };
  },
  ["dashboard-executive-performance-v1"],
  { revalidate: 120 }
);

export async function fetchPartnerPerformanceBundle(partnerId: string) {
  const supabase = createAdminClient();
  const latest = await fetchCurrentSnapshot();
  if (!latest) {
    return {
      snapshot: null,
      win_forecast_amount_million: 0,
      win_forecast_count: 0,
      all_opportunity_amount_million: 0,
      all_opportunity_count: 0,
      new_reg_amount_million: 0,
      new_reg_count: 0,
      revenue_amount_million: 0,
      revenue_count: 0,
      revenue_has_data: false,
      opportunities: [] as PartnerPipelineOpportunity[],
      win_probability_breakdown: [] as Array<{ label: string; amount_million: number; count: number }>
    };
  }

  const [{ data: opportunities }, { data: revenueRows }] = await Promise.all([
    supabase
      .from("partner_pipeline_opportunities")
      .select("*")
      .eq("snapshot_id", latest.id)
      .eq("matched_partner_id", partnerId),
    supabase
      .from("partner_revenue_records")
      .select("*")
      .eq("matched_partner_id", partnerId)
      .eq("revenue_year", 2025)
  ]);

  const rows = (opportunities ?? []).map((row) =>
    mapOpportunity(row as Record<string, unknown>)
  );

  const allOpportunityRows = rows.filter(isWinForecastPipelineRow);
  const expectedWinRows = rows.filter(isExpectedWinPartnerPipeline);
  const newRows = rows.filter(isNewRegPipelineRow);

  const revenue_amount_million = (revenueRows ?? []).reduce(
    (sum, row) => sum + Number((row as PartnerRevenueRecord).product_revenue_million ?? 0),
    0
  );

  return {
    snapshot: latest,
    win_forecast_amount_million: Math.round(
      expectedWinRows.reduce((sum, row) => sum + (row.product_amount_million ?? 0), 0) * 1000
    ) / 1000,
    win_forecast_count: new Set(expectedWinRows.map((row) => row.project_code)).size,
    all_opportunity_amount_million: Math.round(
      allOpportunityRows.reduce((sum, row) => sum + (row.product_amount_million ?? 0), 0) * 1000
    ) / 1000,
    all_opportunity_count: new Set(allOpportunityRows.map((row) => row.project_code)).size,
    new_reg_amount_million: Math.round(
      newRows.reduce((sum, row) => sum + (row.product_amount_million ?? 0), 0)
    ),
    new_reg_count: new Set(newRows.map((row) => row.project_code)).size,
    revenue_amount_million: Math.round(revenue_amount_million),
    revenue_count: (revenueRows ?? []).length,
    revenue_has_data: (revenueRows ?? []).length > 0,
    opportunities: rows,
    win_probability_breakdown: buildWinProbabilityBucketStats(allOpportunityRows)
  };
}

export async function fetchPerformanceOpportunities(snapshotId?: string) {
  const supabase = createAdminClient();
  let targetSnapshotId = snapshotId;
  if (!targetSnapshotId) {
    const current = await fetchCurrentSnapshot();
    targetSnapshotId = current?.id;
  }
  if (!targetSnapshotId) return { snapshot: null, opportunities: [] as PartnerPipelineOpportunity[] };

  const [snapshotResult, opportunityRows] = await Promise.all([
    supabase.from("partner_performance_snapshots").select("*").eq("id", targetSnapshotId).single(),
    fetchSnapshotOpportunityRows(supabase, targetSnapshotId, "*")
  ]);

  return {
    snapshot: snapshotResult.data ? mapSnapshot(snapshotResult.data as Record<string, unknown>) : null,
    opportunities: opportunityRows
      .map((row) => mapOpportunity(row))
      .sort((a, b) => (b.product_amount_million ?? 0) - (a.product_amount_million ?? 0))
  };
}
