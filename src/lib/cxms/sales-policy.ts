import type { Item } from "./model";

/**
 * 매출 집계 공용 정책 (금액 정본: CXMS).
 * - 매출은 결재완료 건만 집계한다.
 * - 기준일(오늘) 이후 매출일·날짜 없는 매출은 기본 집계에서 제외한다.
 *   사업 추적 화면만 전 기간(미래 포함)을 보여준다.
 * - 금액이 없는(null) 매출은 건수·합계 모두 제외한다.
 * - 솔루션/유지보수 구분 금액이 0인 건은 해당 구분 집계에서 제외한다.
 */
export type SaleMode = "솔루션" | "유지보수" | "전체 매출";

export const isApprovedSale = (item: Item) =>
  item.type === "매출" && item.stage === "결재완료";

const DATE_RE = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])/;

export const saleDateKey = (item: Item): string | null =>
  DATE_RE.test(item.date) ? item.date.slice(0, 10) : null;

export const isFutureSale = (item: Item, today: string) => {
  const date = saleDateKey(item);
  return date != null && date > today;
};

/** 기준일 포함 여부. 날짜가 없거나 형식이 다르면 기준일 집계에서 제외한다. */
export const saleWithinCutoff = (item: Item, through: string) => {
  const date = saleDateKey(item);
  return date != null && date <= through;
};

export function saleValue(item: Item, mode: SaleMode): number | null {
  const value =
    mode === "솔루션" ? item.product : mode === "유지보수" ? item.maintenance : item.amount;
  return value ?? null;
}

/** 집계에 넣을 값인지. null 제외, 구분 금액 0 제외(전체 매출 0원은 포함). */
export const isCountableSaleValue = (value: number | null, mode: SaleMode): value is number =>
  value != null && (mode === "전체 매출" || value !== 0);
