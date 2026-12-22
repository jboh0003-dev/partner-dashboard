import { redirect } from "next/navigation";

// 구 실적 화면은 종료됐다. 금액 정본은 CXMS 기반 매출분석이다.
export default function LegacyPerformancePage() {
  redirect("/dashboard/revenue");
}
