import { legacyPerformanceGone } from "@/lib/performance/legacy-gone";

// 구 실적 잔재: 얇은 종료 래퍼. 테이블 데이터는 보존하고 정본은 CXMS 매출분석이다.
export async function POST() {
  return legacyPerformanceGone();
}
