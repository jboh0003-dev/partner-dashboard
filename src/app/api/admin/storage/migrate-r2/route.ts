import { publicErrorMessage } from "@/lib/api-error";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessAdmin } from "@/lib/auth/require-admin";
import { PARTNER_DOCUMENTS_BUCKET } from "@/lib/documents/constants";
import { listPartnerDocumentStorageObjects } from "@/lib/storage/partner-documents-audit";
import {
  headPartnerDocumentR2, isR2Configured, uploadPartnerDocument
} from "@/lib/storage/partner-documents-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const Input = z.object({
  limit: z.number().int().min(1).max(200).default(50),
  cursor: z.number().int().min(0).default(0)
});

/**
 * Supabase partner-documents -> R2 복사 (관리자 전용, 삭제 없음).
 * 재실행 시 크기+SHA-256 메타데이터가 같은 파일은 건너뛴다.
 * cursor/next_cursor로 나눠 호출한다.
 */
export async function POST(request: Request) {
  const denied = await rejectUnlessAdmin();
  if (denied) return denied;
  if (!isR2Configured()) {
    return NextResponse.json(
      { ok: false, message: "R2 환경변수(R2_ACCOUNT_ID/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY/R2_BUCKET)가 없습니다." },
      { status: 400 }
    );
  }
  try {
    const input = Input.parse(await request.json().catch(() => ({})));
    const supabase = createAdminClient();
    const objects = (await listPartnerDocumentStorageObjects(supabase, { source: "supabase" }))
      .sort((a, b) => a.path.localeCompare(b.path));
    const batch = objects.slice(input.cursor, input.cursor + input.limit);
    let copied = 0, skipped = 0, copiedBytes = 0;
    const failures: Array<{ path: string; message: string }> = [];

    for (const object of batch) {
      try {
        const existing = await headPartnerDocumentR2(object.path);
        const { data: blob, error } = await supabase.storage
          .from(PARTNER_DOCUMENTS_BUCKET).download(object.path);
        if (error || !blob) throw new Error(error?.message ?? "Supabase 다운로드 실패");
        const buffer = Buffer.from(await blob.arrayBuffer());
        const digest = createHash("sha256").update(buffer).digest("hex");
        if (existing && existing.size_bytes === buffer.length && existing.sha256 === digest) {
          skipped += 1; continue;
        }
        const { error: uploadError } = await uploadPartnerDocument(
          supabase, object.path, buffer, blob.type || object.mimetype || "application/octet-stream",
          { upsert: true, sha256: digest }
        );
        if (uploadError) throw new Error(uploadError);
        const verified = await headPartnerDocumentR2(object.path);
        if (!verified || verified.size_bytes !== buffer.length || verified.sha256 !== digest) {
          throw new Error("R2 복사 후 크기/해시 검증 실패");
        }
        copied += 1; copiedBytes += buffer.length;
      } catch (e) {
        failures.push({ path: object.path, message: publicErrorMessage(e, "복사 실패") });
      }
    }
    const nextCursor = input.cursor + batch.length;
    return NextResponse.json({
      ok: failures.length === 0,
      total: objects.length,
      processed: batch.length,
      copied, skipped, copied_bytes: copiedBytes,
      failures,
      next_cursor: nextCursor < objects.length ? nextCursor : null
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: publicErrorMessage(error, "R2 이전 실패") },
      { status: 500 }
    );
  }
}
