export async function POST() {
  return Response.json({ ok: false, message: "신규 파트너 신청 접수가 종료되었습니다." }, { status: 410 });
}
