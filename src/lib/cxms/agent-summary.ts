import type { Item, Partner } from "./model";
import { isApprovedSale, isCountableSaleValue, saleWithinCutoff } from "./sales-policy";

/**
 * Partner Agent용 CXMS 스냅샷 요약.
 * 영업기회=인벤토리, 매출=결재완료·기준일 이내(공용 정책), 금액 단위 원.
 * 수주 예상: 확도 50%(F)·75·90·100 (50%(U)·25·0 제외, 구 엑셀 기준 유지).
 */
export function isExpectedWinStage(stage: string | null | undefined): boolean {
  const label = String(stage ?? "").replace(/\s/g, "").toUpperCase();
  if (!label) return false;
  if (/50%?\(U\)/.test(label) || /50%U/.test(label)) return false;
  if (/50%?\(F\)/.test(label) || /50%F/.test(label)) return true;
  const match = label.match(/^(\d+(?:\.\d+)?)%?$/);
  if (!match) return false;
  const value = Number(match[1]);
  return value === 75 || value === 90 || value === 100;
}

export type CxmsAgentSummary = {
  collectedAt: string;
  opportunities: Item[];
  expected: Item[];
  sales: Item[];
  salesByPartner: Array<{ id: string; name: string; count: number; amount: number }>;
};

export function summarizeCxmsForAgent(
  rows: Item[],
  directory: Partner[],
  today: string,
  collectedAt: string
): CxmsAgentSummary {
  const names = new Map(directory.map((p) => [p.id, p.name]));
  const opportunities = rows.filter((r) => r.type === "영업기회");
  const expected = opportunities.filter(
    (r) => r.year === today.slice(0, 4) && isExpectedWinStage(r.stage)
  );
  const sales = rows.filter(
    (r) => isApprovedSale(r) && saleWithinCutoff(r, today) && isCountableSaleValue(r.amount, "전체 매출")
  );
  const grouped = new Map<string, { id: string; name: string; count: number; amount: number }>();
  for (const sale of sales) {
    if (sale.year !== today.slice(0, 4)) continue;
    const entry = grouped.get(sale.id) ?? {
      id: sale.id,
      name: names.get(sale.id) ?? "기존 파트너",
      count: 0,
      amount: 0
    };
    entry.count += 1;
    entry.amount += sale.amount ?? 0;
    grouped.set(sale.id, entry);
  }
  return {
    collectedAt,
    opportunities,
    expected,
    sales,
    salesByPartner: [...grouped.values()].sort((a, b) => b.amount - a.amount)
  };
}

export const sumItemAmounts = (items: Item[]): number | null => {
  let total = 0;
  let seen = false;
  for (const item of items) {
    if (item.amount != null) {
      seen = true;
      total += item.amount;
    }
  }
  return seen ? total : null;
};
