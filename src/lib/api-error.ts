/**
 * 사용자 화면에 원시 오류(DB·Zod 영문·스택성 메시지)를 노출하지 않는다.
 * 한국어로 작성된 의도적 안내 문구만 통과시키고 나머지는 fallback으로 바꾼다.
 */
const TECHNICAL_MARKERS =
  /duplicate key|violates|relation|column|syntax|postgres|supabase|pgrst|jwt|invalid input|does not exist|permission denied|foreign key|unique constraint|null value|stack|at Object\.|ECONN|fetch failed/i;

export function publicErrorMessage(error: unknown, fallback: string): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : "";
  const text = message.trim();
  if (!text) return fallback;
  // Zod 영문 JSON 등 구조화된 원문 차단
  if (text.startsWith("[") || text.startsWith("{")) return fallback;
  if (TECHNICAL_MARKERS.test(text)) return fallback;
  // 한국어 안내 문구만 통과 (영문 원시 오류 차단)
  if (!/[가-힣]/.test(text)) return fallback;
  return text;
}
