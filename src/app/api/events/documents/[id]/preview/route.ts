import { publicErrorMessage } from "@/lib/api-error";
import { NextResponse } from "next/server";
import {
  createEventDocumentSignedUrl,
  eventDocumentRequiresAdmin,
  fetchPartnerEventDocumentRecord,
  isPreviewableEventDocument
} from "@/lib/events/event-document-access";
import { requireProfileAuth } from "@/lib/auth/require-admin";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const profileAuth = await requireProfileAuth();
    if (!profileAuth.ok) return profileAuth.response;
    const { id } = await context.params;
    const wantsJson =
      new URL(request.url).searchParams.get("format") === "json" ||
      request.headers.get("accept")?.includes("application/json");

    const { document, error } = await fetchPartnerEventDocumentRecord(id);
    if (!document) {
      return NextResponse.json({ ok: false, message: error ?? "문서를 찾을 수 없습니다." }, { status: 404 });
    }

    if (eventDocumentRequiresAdmin(document) && !profileAuth.auth.isAdmin) {
      return NextResponse.json(
        { ok: false, message: "관리자 전용 문서입니다." },
        { status: 403 }
      );
    }

    if (!isPreviewableEventDocument(document)) {
      return NextResponse.json(
        {
          ok: false,
          previewable: false,
          message: "이 파일 형식은 다운로드 후 확인해 주세요."
        },
        { status: 415 }
      );
    }

    const { url, error: signError } = await createEventDocumentSignedUrl(document, "inline");
    if (!url) {
      return NextResponse.json(
        { ok: false, message: signError ?? "미리보기 URL 생성에 실패했습니다." },
        { status: 500 }
      );
    }

    if (wantsJson) {
      return NextResponse.json({
        ok: true,
        previewable: true,
        url,
        extension: document.file_extension
      });
    }

    return NextResponse.redirect(url);
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: publicErrorMessage(error, "미리보기 실패") },
      { status: 400 }
    );
  }
}
