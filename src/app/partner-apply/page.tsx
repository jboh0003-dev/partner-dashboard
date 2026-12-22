export const metadata = {
  title: "오케스트로 파트너 신청 종료",
  description: "파트너 신청 접수가 종료됐습니다"
};

// 외부 파트너 신청 포털 종료 안내. 기존 신청 데이터는 관리자 화면에서만 조회한다.
export default function PartnerApplyClosedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-slate-100 to-slate-50 px-4 py-10">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">파트너 신청 접수가 종료됐습니다</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          온라인 파트너 신청은 더 이상 받지 않습니다.
          기존 신청 관련 문의는 오케스트로 담당자에게 연락해 주세요.
        </p>
      </section>
    </main>
  );
}
