import { NextResponse } from "next/server";

/**
 * 구 실적(performance) 화면·API는 종료됐다.
 * 금액 정본은 CXMS 기반 매출분석(/dashboard/revenue)이며,
 * 구 스냅샷 테이블은 파트너 상세·Partner Agent의 참고 조회용으로만 보존한다.
 * 데이터는 삭제하지 않으며, 새 구 실적 업로드/매칭/내보내기는 받지 않는다.
 */
export function legacyPerformanceGone() {
  return NextResponse.json(
    {
      ok: false,
      message: "구 실적 기능은 종료됐습니다. 금액 정본은 CXMS 매출분석입니다.",
      redirect: "/dashboard/revenue"
    },
    { status: 410, headers: { "Cache-Control": "no-store" } }
  );
}
