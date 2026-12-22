// Shared CXMS amount formatting/summing. Amounts stay in won; no unit conversion here.
export const formatAmount = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("ko-KR", { maximumFractionDigits: 3 });

export const formatWon = (n: number | null | undefined) =>
  n == null ? "—" : formatAmount(n) + "원";

// Null when every value is missing; missing values contribute 0 otherwise.
export function sumNullable(values: Iterable<number | null | undefined>): number | null {
  let total = 0;
  let seen = false;
  for (const v of values) {
    if (v != null) {
      seen = true;
      total += v;
    }
  }
  return seen ? total : null;
}

export const sumAmounts = (items: { amount: number | null }[]) =>
  sumNullable(items.map((i) => i.amount));
