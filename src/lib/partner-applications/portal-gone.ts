import { NextResponse } from "next/server";

/**
 * 외부 파트너 신청 포털은 종료됐다 (신규 접수 종료).
 * 기존 신청 데이터는 삭제하지 않으며, 관리자 잔여 처리 화면
 * (/dashboard/partner-applications)에서 조회만 가능하다.
 */
export function partnerPortalGone() {
  return NextResponse.json(
    {
      ok: false,
      message: "파트너 신청 접수가 종료됐습니다. 기존 신청 관련 문의는 담당자에게 연락해 주세요."
    },
    { status: 410, headers: { "Cache-Control": "no-store" } }
  );
}
