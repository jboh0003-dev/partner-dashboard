import { publicErrorMessage } from "@/lib/api-error";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessAdmin } from "@/lib/auth/require-admin";
import { PARTNER_DOCUMENTS_BUCKET } from "@/lib/documents/constants";
import { listPartnerDocumentStorageObjects } from "@/lib/storage/partner-documents-audit";
import {
  headPartnerDocumentR2, isR2Configured
} from "@/lib/storage/partner-documents-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const Input = z.object({
  limit: z.number().int().min(1).max(200).default(50),
  cursor: z.number().int().min(0).default(0)
});

/**
 * R2 복사·검증이 끝난 Supabase partner-documents 원본 삭제 (관리자 전용).
 * 파일마다 Supabase 원본을 내려받아 SHA-256을 계산하고, R2 객체가 존재하며
 * 크기 + x-amz-meta-sha256 메타데이터가 원본과 정확히 일치할 때만 삭제한다.
 * R2 미존재/불일치/검증 오류는 삭제하지 않고 failures에 보고한다.
 * 다른 버킷(partner-applications 등)은 건드리지 않는다.
 *
 * 삭제하면 목록이 줄어들므로 next_cursor는 삭제된 개수만큼 당겨서 계산한다.
 * (cursor + 이번 배치에서 남아 있는 개수) 가 삭제 후 전체 개수보다 작을 때만 이어간다.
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
    let deleted = 0, skipped = 0, deletedBytes = 0;
    const failures: Array<{ path: string; message: string }> = [];

    for (const object of batch) {
      try {
        const { data: blob, error } = await supabase.storage
          .from(PARTNER_DOCUMENTS_BUCKET).download(object.path);
        if (error || !blob) throw new Error(error?.message ?? "Supabase 다운로드 실패");
        const buffer = Buffer.from(await blob.arrayBuffer());
        const digest = createHash("sha256").update(buffer).digest("hex");

        const existing = await headPartnerDocumentR2(object.path);
        if (!existing) {
          skipped += 1;
          failures.push({ path: object.path, message: "R2에 파일이 없어 삭제하지 않았습니다." });
          continue;
        }
        if (existing.size_bytes !== buffer.length || existing.sha256 !== digest) {
          skipped += 1;
          failures.push({
            path: object.path,
            message: "R2 사본의 크기/해시가 원본과 달라 삭제하지 않았습니다."
          });
          continue;
        }

        const { data: removed, error: removeError } = await supabase.storage
          .from(PARTNER_DOCUMENTS_BUCKET).remove([object.path]);
        if (removeError) throw new Error(removeError.message);
        if (!removed || removed.length === 0) {
          throw new Error("Supabase 삭제 결과가 비어 있습니다.");
        }
        deleted += 1;
        deletedBytes += buffer.length;
      } catch (e) {
        skipped += 1;
        failures.push({
          path: object.path,
          message: publicErrorMessage(e, "원본 삭제 실패")
        });
      }
    }

    const remaining = objects.length - deleted;
    const nextCursor = input.cursor + (batch.length - deleted);
    return NextResponse.json({
      ok: failures.length === 0,
      total: objects.length,
      processed: batch.length,
      deleted, skipped, deleted_bytes: deletedBytes,
      failures,
      next_cursor: batch.length > 0 && nextCursor < remaining ? nextCursor : null
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: publicErrorMessage(error, "Supabase 원본 삭제 실패") },
      { status: 500 }
    );
  }
}
