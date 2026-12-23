/**
 * 양식 사전 입력 문구·빈값 표기 센티넬.
 * 저장·표시에서 실제 값으로 취급하지 않는다.
 */
export const SENTINEL_VALUES = new Set(["-", "—", "(명)", "(억)", "명", "억", "미입력"]);

export function isSentinelValue(value: unknown): boolean {
  return SENTINEL_VALUES.has(String(value ?? "").trim());
}

/** 센티넬·빈값이면 null, 아니면 trim한 원문. */
export function nullIfSentinel(value: string | null | undefined): string | null {
  const text = String(value ?? "").trim();
  return text && !SENTINEL_VALUES.has(text) ? text : null;
}
