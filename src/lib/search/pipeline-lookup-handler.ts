import { currentReport, partnerDirectory } from "@/lib/cxms/storage";
import { formatWon } from "@/lib/cxms/amounts";
import { sumItemAmounts, summarizeCxmsForAgent } from "@/lib/cxms/agent-summary";
import { koreaDay } from "@/components/dashboard/revenue-series";
import { formatCount, formatEok, formatMillion, isFy26 } from "@/lib/performance/format";
import { queryHasExpectedWinHint } from "@/lib/search/entity-detect";
import { fetchExecutivePerformanceStats, fetchPartnerPerformanceBundle } from "@/lib/data/partner-performance";
import { isExpectedWinPartnerPipeline } from "@/lib/performance/expected-win";
import { compactSearchQuery } from "@/lib/search/query-normalize";
import type { ParsedSearchQuery, SearchResult } from "@/lib/search/types";

function pipelineResult(partial: Partial<SearchResult> & Pick<SearchResult, "answer" | "intent">): SearchResult {
  return {
    empty: false,
    matchedPartner: null,
    partners: [],
    contacts: [],
    items: [],
    matchStrategy: "none",
    confidence: 1,
    sources: [{ type: "partner_knowledge", label: "구 엑셀 스냅샷(참고용 · 금액 정본은 CXMS 매출분석)" }],
    ...partial
  };
}

function formatTiming(row: {
  expected_win_year?: string | null;
  expected_win_quarter?: string | null;
  expected_win_month?: string | null;
}): string {
  return [row.expected_win_year, row.expected_win_quarter, row.expected_win_month]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .join(" ") || "-";
}

async function handlePipelineLookupLegacy(
  parsed: ParsedSearchQuery,
  partnerId: string | null,
  partnerName: string | null
): Promise<SearchResult> {
  const stats = await fetchExecutivePerformanceStats();
  const latest = stats.latest_snapshot;

  if (!latest) {
    return pipelineResult({
      intent: "pipeline_lookup",
      answer: "현재 등록된 데이터에서 확인되지 않습니다.",
      empty: true,
      menuLinks: [
        { label: "매출분석", href: "/dashboard/revenue" },
      ]
    });
  }

  const compact = compactSearchQuery(parsed.raw);
  const wantsExpected = queryHasExpectedWinHint(parsed.raw);
  const wantsTop = /top|상위|순위|가장많|최다/.test(compact.toLowerCase() + parsed.raw);
  const wantsRevenue = /매출/.test(compact) && !/파이프라인|영업기회|수주/.test(compact);
  const wantsCount = /몇건|건수|몇\s*건/.test(parsed.raw) || /몇건/.test(compact);

  if (partnerId && partnerName) {
    const bundle = await fetchPartnerPerformanceBundle(partnerId);
    const expectedRows = bundle.opportunities.filter(isExpectedWinPartnerPipeline);
    const listRows = wantsExpected
      ? expectedRows
      : bundle.opportunities.filter(
          (row) => row.is_partner_deal && row.is_product_revenue && isFy26(row.expected_win_year)
        );
    const projectLines = listRows.slice(0, 8).map(
      (row) =>
        `- ${row.customer_name ?? "-"} / ${row.project_name ?? "-"} / ${row.project_code} / ${row.win_probability_label ?? "-"} / ${formatTiming(row)} / ${formatMillion(row.product_amount_million)}`
    );

    const answer = wantsExpected
      ? [
          `${partnerName}의 현재 수주 예상 프로젝트는 ${formatCount(bundle.win_forecast_count)}입니다.`,
          `총 제품매출은 약 ${formatEok(bundle.win_forecast_amount_million)}이며, 주요 프로젝트는 다음과 같습니다.`,
          ...projectLines
        ].join("\n")
      : [
          `${partnerName} 파트너 파이프라인 (${latest.snapshot_date} 기준)`,
          `- 파트너 전체 영업기회: ${formatCount(bundle.all_opportunity_count)} · ${formatMillion(bundle.all_opportunity_amount_million)}`,
          `- 수주 예상 프로젝트: ${formatCount(bundle.win_forecast_count)} · ${formatMillion(bundle.win_forecast_amount_million)}`,
          `- 2025 매출: ${formatCount(bundle.revenue_count)} · ${formatMillion(bundle.revenue_amount_million)}`,
          projectLines.length ? "영업기회 프로젝트:" : "",
          ...projectLines
        ]
          .filter(Boolean)
          .join("\n");

    return pipelineResult({
      intent: "pipeline_lookup",
      answer,
      matchStrategy: "exact",
      partnerId,
      matchedPartner: { id: partnerId, name: partnerName, href: `/dashboard/revenue?partner=${partnerId}` },
      menuLinks: [
        { label: `${partnerName} 상세`, href: `/dashboard/revenue?partner=${partnerId}` },
        { label: "매출분석", href: "/dashboard/revenue" }
      ],
      summaryCards: [
        { label: "전체 영업기회", value: formatCount(bundle.all_opportunity_count) },
        { label: "수주 예상", value: formatCount(bundle.win_forecast_count) },
        { label: "2025 매출", value: formatMillion(bundle.revenue_amount_million) }
      ]
    });
  }

  if (wantsRevenue || (wantsTop && /매출/.test(compact))) {
    const lines = stats.revenue_top10
      .slice(0, 10)
      .map(
        (row, index) =>
          `${index + 1}. ${row.partner_name} — ${formatMillion(row.product_revenue_million)} / ${formatCount(row.project_count)}`
      );
    return pipelineResult({
      intent: "pipeline_lookup",
      answer:
        lines.length > 0
          ? `2025 파트너 매출 Top 10 (${latest.snapshot_date} 기준)\n${lines.join("\n")}`
          : "현재 등록된 데이터에서 확인되지 않습니다.",
      empty: lines.length === 0,
      sources: [{ type: "partner_knowledge", label: "구 엑셀 스냅샷(참고용 · 금액 정본은 CXMS 매출분석)" }],
      menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }]
    });
  }

  if (wantsTop && wantsExpected) {
    const byCount = [...stats.expected_win_top10].sort((a, b) => b.project_count - a.project_count);
    const lines = byCount
      .slice(0, 10)
      .map(
        (row, index) =>
          `${index + 1}. ${row.partner_name} — ${formatCount(row.project_count)} · ${formatMillion(row.amount_million)}`
      );
    return pipelineResult({
      intent: "pipeline_lookup",
      answer: `수주 예상 프로젝트 상위 파트너 (${latest.snapshot_date} 기준)\n${lines.join("\n") || "현재 등록된 데이터에서 확인되지 않습니다."}`,
      empty: lines.length === 0,
      menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }]
    });
  }

  if (wantsTop) {
    const rows = stats.all_opportunity_top10;
    const lines = rows
      .slice(0, 10)
      .map(
        (row, index) =>
          `${index + 1}. ${row.partner_name} — ${formatMillion(row.amount_million)} / ${formatCount(row.project_count)}`
      );
    return pipelineResult({
      intent: "pipeline_lookup",
      answer: `파트너 전체 영업기회 상위 (${latest.snapshot_date} 기준)\n${lines.join("\n")}`,
      menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }]
    });
  }

  const share =
    stats.all_opportunity_amount_million > 0
      ? Math.round((stats.expected_win_amount_million / stats.all_opportunity_amount_million) * 1000) / 10
      : null;

  const answer = wantsExpected
    ? `수주 예상 프로젝트는 ${latest.snapshot_date} 기준 ${formatCount(stats.expected_win_count)}, ${formatMillion(stats.expected_win_amount_million)}입니다. (50%(F)·75%·90%·100%, 50%(U) 제외)`
    : `파트너 전체 영업기회는 ${latest.snapshot_date} 기준 ${formatCount(stats.all_opportunity_count)}, ${formatMillion(stats.all_opportunity_amount_million)}입니다.${
        wantsCount ? "" : share != null ? ` 수주 예상은 ${formatCount(stats.expected_win_count)} · ${formatMillion(stats.expected_win_amount_million)} (${share}%)입니다.` : ""
      }`;

  return pipelineResult({
    intent: "pipeline_lookup",
    answer,
    menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }],
    summaryCards: [
      { label: "파트너 전체 영업기회", value: formatCount(stats.all_opportunity_count) },
      { label: "수주 예상", value: formatCount(stats.expected_win_count) }
    ]
  });
}

function cxmsResult(partial: Partial<SearchResult> & Pick<SearchResult, "answer" | "intent">): SearchResult {
  return pipelineResult({
    sources: [{ type: "partner_knowledge", label: "CXMS 매출분석 스냅샷(금액 정본)" }],
    ...partial
  });
}

/**
 * Agent 파이프라인·매출 조회는 CXMS 스냅샷을 정본으로 읽는다.
 * 스냅샷이 없거나 읽기 실패하면 기존 구 엑셀 스냅샷 조회로 폴백해
 * 기존 데이터 형태·답변을 유지한다.
 */
export async function handlePipelineLookup(
  parsed: ParsedSearchQuery,
  partnerId: string | null,
  partnerName: string | null
): Promise<SearchResult> {
  try {
    const [snapshot, directory] = await Promise.all([
      currentReport(undefined, true),
      partnerDirectory()
    ]);
    if (!snapshot?.report?.rows?.length) throw new Error("cxms_snapshot_empty");
    const today = koreaDay(new Date());
    const year = today.slice(0, 4);
    const summary = summarizeCxmsForAgent(snapshot.report.rows, directory, today, snapshot.report.time);
    const basis = new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric"
    }).format(new Date(snapshot.report.time));
    const compact = compactSearchQuery(parsed.raw);
    const wantsExpected = queryHasExpectedWinHint(parsed.raw);
    const wantsTop = /top|상위|순위|가장많|최다/.test(compact.toLowerCase() + parsed.raw);
    const wantsRevenue = /매출/.test(compact) && !/파이프라인|영업기회|수주/.test(compact);
    const wantsCount = /몇건|건수|몇\s*건/.test(parsed.raw) || /몇건/.test(compact);
    const projectLine = (row: (typeof summary.opportunities)[number]) =>
      `- ${row.client || "-"} / ${row.name || "-"} / ${row.code} / ${row.stage || "-"} / ${row.year} ${row.date || ""} / ${formatWon(row.amount)}`;

    if (partnerId && partnerName) {
      const own = summary.opportunities.filter((r) => r.id === partnerId);
      const ownExpected = summary.expected.filter((r) => r.id === partnerId);
      const ownSales = summary.sales.filter((r) => r.id === partnerId && r.year === year);
      const listRows = (wantsExpected ? ownExpected : own.filter((r) => r.year === year)).slice(0, 8);
      const answer = wantsExpected
        ? [
            `${partnerName}의 현재 수주 예상 프로젝트는 ${formatCount(ownExpected.length)}입니다.`,
            `총 예상 제품금액은 ${formatWon(sumItemAmounts(ownExpected))}이며, 주요 프로젝트는 다음과 같습니다.`,
            ...listRows.map(projectLine)
          ].join("\n")
        : [
            `${partnerName} 파트너 파이프라인 (CXMS ${basis} 기준)`,
            `- 파트너 전체 영업기회: ${formatCount(own.length)} · ${formatWon(sumItemAmounts(own))}`,
            `- 수주 예상 프로젝트: ${formatCount(ownExpected.length)} · ${formatWon(sumItemAmounts(ownExpected))}`,
            `- ${year} 매출: ${formatCount(ownSales.length)} · ${formatWon(sumItemAmounts(ownSales))}`,
            listRows.length ? "영업기회 프로젝트:" : "",
            ...listRows.map(projectLine)
          ].filter(Boolean).join("\n");
      return cxmsResult({
        intent: "pipeline_lookup",
        answer,
        matchStrategy: "exact",
        partnerId,
        matchedPartner: { id: partnerId, name: partnerName, href: `/dashboard/revenue?partner=${partnerId}` },
        menuLinks: [
          { label: `${partnerName} 상세`, href: `/dashboard/revenue?partner=${partnerId}` },
          { label: "매출분석", href: "/dashboard/revenue" }
        ],
        summaryCards: [
          { label: "전체 영업기회", value: formatCount(own.length) },
          { label: "수주 예상", value: formatCount(ownExpected.length) },
          { label: `${year} 매출`, value: formatWon(sumItemAmounts(ownSales)) }
        ]
      });
    }

    if (wantsRevenue || (wantsTop && /매출/.test(compact))) {
      const lines = summary.salesByPartner.slice(0, 10).map(
        (row, index) => `${index + 1}. ${row.name} — ${formatWon(row.amount)} / ${formatCount(row.count)}`
      );
      return cxmsResult({
        intent: "pipeline_lookup",
        answer: lines.length > 0
          ? `${year} 파트너 매출 Top 10 (CXMS ${basis} 기준, 오늘까지 결재완료)\n${lines.join("\n")}`
          : "현재 등록된 데이터에서 확인되지 않습니다.",
        empty: lines.length === 0,
        menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }]
      });
    }

    const topBy = (items: typeof summary.opportunities) => {
      const grouped = new Map<string, { name: string; count: number; amount: number }>();
      const names = new Map(directory.map((d) => [d.id, d.name]));
      for (const item of items) {
        const entry = grouped.get(item.id) ?? { name: names.get(item.id) ?? "기존 파트너", count: 0, amount: 0 };
        entry.count += 1;
        entry.amount += item.amount ?? 0;
        grouped.set(item.id, entry);
      }
      return [...grouped.values()].sort((a, b) => b.amount - a.amount).slice(0, 10);
    };

    if (wantsTop && wantsExpected) {
      const lines = [...topBy(summary.expected)].sort((a, b) => b.count - a.count)
        .map((row, index) => `${index + 1}. ${row.name} — ${formatCount(row.count)} · ${formatWon(row.amount)}`);
      return cxmsResult({
        intent: "pipeline_lookup",
        answer: `수주 예상 프로젝트 상위 파트너 (CXMS ${basis} 기준)\n${lines.join("\n") || "현재 등록된 데이터에서 확인되지 않습니다."}`,
        empty: lines.length === 0,
        menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }]
      });
    }

    if (wantsTop) {
      const lines = topBy(summary.opportunities)
        .map((row, index) => `${index + 1}. ${row.name} — ${formatWon(row.amount)} / ${formatCount(row.count)}`);
      return cxmsResult({
        intent: "pipeline_lookup",
        answer: `파트너 전체 영업기회 상위 (CXMS ${basis} 기준)\n${lines.join("\n")}`,
        menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }]
      });
    }

    const totalAmount = sumItemAmounts(summary.opportunities);
    const expectedAmount = sumItemAmounts(summary.expected);
    const share = totalAmount && expectedAmount != null
      ? Math.round((expectedAmount / totalAmount) * 1000) / 10
      : null;
    const answer = wantsExpected
      ? `수주 예상 프로젝트는 CXMS ${basis} 기준 ${formatCount(summary.expected.length)}, ${formatWon(expectedAmount)}입니다. (확도 50%(F)·75·90·100, 50%(U) 제외)`
      : `파트너 전체 영업기회는 CXMS ${basis} 기준 ${formatCount(summary.opportunities.length)}, ${formatWon(totalAmount)}입니다.${
          wantsCount ? "" : share != null ? ` 수주 예상은 ${formatCount(summary.expected.length)} · ${formatWon(expectedAmount)} (${share}%)입니다.` : ""
        }`;
    return cxmsResult({
      intent: "pipeline_lookup",
      answer,
      menuLinks: [{ label: "매출분석", href: "/dashboard/revenue" }],
      summaryCards: [
        { label: "파트너 전체 영업기회", value: formatCount(summary.opportunities.length) },
        { label: "수주 예상", value: formatCount(summary.expected.length) }
      ]
    });
  } catch {
    return handlePipelineLookupLegacy(parsed, partnerId, partnerName);
  }
}
