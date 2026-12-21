import { createClient } from "@/lib/supabase/client";
import { PARTNER_DOCUMENTS_BUCKET } from "@/lib/documents/constants";

export type PreparedUploadTarget = {
  path: string;
  token?: string | null;
  upload_url?: string | null;
  storage?: string | null;
};

/** 서버가 준비한 업로드 대상(R2 presigned PUT 또는 Supabase signed upload)으로 파일을 올린다. */
export async function uploadToPreparedTarget(
  prepared: PreparedUploadTarget, file: Blob, contentType: string
): Promise<void> {
  if (prepared.upload_url) {
    const res = await fetch(prepared.upload_url, {
      method: "PUT",
      headers: { "Content-Type": contentType || "application/octet-stream" },
      body: file
    });
    if (!res.ok) throw new Error(`Storage 업로드 실패 (${res.status})`);
    return;
  }
  if (!prepared.token) throw new Error("보안 업로드 경로가 없습니다.");
  const { error } = await createClient().storage
    .from(PARTNER_DOCUMENTS_BUCKET)
    .uploadToSignedUrl(prepared.path, prepared.token, file, { contentType });
  if (error) throw new Error("Storage 업로드 실패: " + error.message);
}
