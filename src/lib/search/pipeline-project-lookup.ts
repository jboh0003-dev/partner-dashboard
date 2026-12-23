import { currentReport, partnerDirectory } from "@/lib/cxms/storage";
import { formatWon } from "@/lib/cxms/amounts";
import { sumItemAmounts } from "@/lib/cxms/agent-summary";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatMillion } from "@/lib/performance/format";
import type { SearchResult } from "@/lib/search/types";

async function lookupCxmsProject(code: string): Promise<SearchResult | null> {
  const [snapshot, directory] = await Promise.all([
    currentReport(undefined, true),
    partnerDirectory()
  ]);
  const rows = snapshot?.report?.rows ?? [];
  const matched = rows.filter((r) => r.code.toUpperCase() === code);
  if (!matched.length) return null;
  const inventory = matched.find((r) => r.type === "영업기회") ?? matched[0];
  const names = new Map(directory.map((d) => [d.id, d.name]));
  const partnerName = names.get(inventory.id) ?? "기존 파트너";
  const sales = matched.filter((r) => r.type === "매출");
  const orders = matched.filter((r) => r.type === "수주");
  return {
    answer: [
      `프로젝트 ${inventory.code}`,
      `고객: ${inventory.client || "-"}`,
      `프로젝트명: ${inventory.name || "-"}`,
      `파트너: ${partnerName}`,
      `수주확도: ${inventory.stage || "-"}`,
      `예상 제품금액: ${formatWon(inventory.amount)}`,
      `예상: ${[inventory.year, inventory.date].filter(Boolean).join(" ") || "-"}`,
      `수주 ${orders.length}건 · 결재완료 매출 ${sales.length}건 ${formatWon(sumItemAmounts(sales))}`
    ].join("\n"),
    intent: "pipeline_lookup",
    empty: false,
    matchedPartner: { id: inventory.id, name: partnerName, href: `/dashboard/revenue?partner=${inventory.id}` },
    partners: [{ id: inventory.id, name: partnerName, href: `/dashboard/partners/${inventory.id}` }],
    contacts: [],
    items: [{
      id: inventory.code,
      title: inventory.name || inventory.code,
      subtitle: `${partnerName} · ${inventory.stage || "-"}`,
      href: `/dashboard/revenue?partner=${inventory.id}`
    }],
    sources: [{ type: "partner_knowledge", label: "CXMS 매출분석 스냅샷(금액 정본)" }],
    matchStrategy: "exact",
    menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }]
  };
}

export async function lookupOpportunityByProjectCode(projectCode: string): Promise<SearchResult> {
  // CXMS 스냅샷 우선. 없거나 읽기 실패하면 구 엑셀 스냅샷으로 폴백한다.
  try {
    const cxms = await lookupCxmsProject(projectCode.trim().toUpperCase());
    if (cxms) return cxms;
  } catch {
    // fall through to legacy snapshot
  }
  return lookupLegacyOpportunityByProjectCode(projectCode);
}

async function lookupLegacyOpportunityByProjectCode(projectCode: string): Promise<SearchResult> {
  const code = projectCode.trim().toUpperCase();
  const supabase = createAdminClient();
  const { data: snapshot } = await supabase
    .from("partner_performance_snapshots")
    .select("id, snapshot_date")
    .eq("is_current", true)
    .maybeSingle();

  if (!snapshot?.id) {
    return {
      answer: "현재 등록된 데이터에서 확인되지 않습니다.",
      intent: "pipeline_lookup",
      empty: true,
      matchedPartner: null,
      partners: [],
      contacts: [],
      items: [],
      sources: [{ type: "partner_knowledge", label: "구 엑셀 스냅샷(참고용 · 금액 정본은 CXMS 매출분석)" }],
      matchStrategy: "none",
      menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }]
    };
  }

  const { data } = await supabase
    .from("partner_pipeline_opportunities")
    .select(
      "project_code, customer_name, project_name, partner_name, matched_partner_id, matched_partner_name, win_probability_label, product_amount_million, expected_win_year, expected_win_quarter"
    )
    .eq("snapshot_id", snapshot.id)
    .ilike("project_code", code)
    .limit(5);

  const row = (data ?? [])[0];
  if (!row) {
    return {
      answer: "현재 등록된 데이터에서 확인되지 않습니다.",
      intent: "pipeline_lookup",
      empty: true,
      matchedPartner: null,
      partners: [],
      contacts: [],
      items: [],
      sources: [{ type: "partner_knowledge", label: "구 엑셀 스냅샷(참고용 · 금액 정본은 CXMS 매출분석)" }],
      matchStrategy: "none",
      menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }]
    };
  }

  const partnerName = String(row.matched_partner_name ?? row.partner_name ?? "-");
  const partnerId = row.matched_partner_id ? String(row.matched_partner_id) : null;
  return {
    answer: [
      `프로젝트 ${String(row.project_code)}`,
      `고객: ${String(row.customer_name ?? "-")}`,
      `프로젝트명: ${String(row.project_name ?? "-")}`,
      `파트너: ${partnerName}`,
      `수주확도: ${String(row.win_probability_label ?? "-")}`,
      `금액: ${formatMillion(Number(row.product_amount_million ?? 0))}`,
      `예상: ${[row.expected_win_year, row.expected_win_quarter].filter(Boolean).join(" ") || "-"}`
    ].join("\n"),
    intent: "pipeline_lookup",
    empty: false,
    matchedPartner: partnerId
      ? { id: partnerId, name: partnerName, href: `/dashboard/revenue?partner=${partnerId}` }
      : null,
    partners: partnerId
      ? [{ id: partnerId, name: partnerName, href: `/dashboard/partners/${partnerId}` }]
      : [],
    contacts: [],
    items: [
      {
        id: String(row.project_code),
        title: String(row.project_name ?? row.project_code),
        subtitle: `${partnerName} · ${String(row.win_probability_label ?? "-")}`,
        href: partnerId ? `/dashboard/revenue?partner=${partnerId}` : "/dashboard/revenue"
      }
    ],
    sources: [{ type: "partner_knowledge", label: "구 엑셀 스냅샷(참고용 · 금액 정본은 CXMS 매출분석)" }],
    matchStrategy: "exact",
    menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }]
  };
}
