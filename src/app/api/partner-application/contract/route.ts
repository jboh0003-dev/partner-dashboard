import { rejectUnlessAdmin } from "@/lib/auth/require-admin";
import { partnerPortalGone } from "@/lib/partner-applications/portal-gone";

// 외부 파트너 신청 포털 종료 — 신규 접수/조회/제출을 받지 않는다. 데이터는 보존.
export async function POST() {
  const adminGuard = await rejectUnlessAdmin();
  if (adminGuard) return adminGuard;
  return partnerPortalGone();
}

