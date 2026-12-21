import { createAdminClient } from "@/lib/supabase/admin";
import { EVENT_DOCUMENTS_BUCKET } from "@/lib/events/event-storage";

export const EVENT_DOCUMENT_SIGNED_URL_TTL_SECONDS = 600;

export { resolveEventDocumentExtension, getEventDocumentDownloadFileName, isPreviewableEventDocument } from './event-document-presentation';
import { getEventDocumentDownloadFileName } from './event-document-presentation';
import { isAdminOnlyEventDocument } from "./event-visibility";
import type { PartnerEventDocumentRecord } from './event-document-presentation';
export type { PartnerEventDocumentRecord } from './event-document-presentation';

function isSafeEventStoragePath(path: string): boolean {
  const trimmed = path.trim();
  if (!trimmed || trimmed.startsWith("/") || trimmed.includes("..")) return false;
  return true;
}

export async function fetchPartnerEventDocumentRecord(
  id: string
): Promise<{ document: PartnerEventDocumentRecord | null; error?: string }> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("partner_event_documents")
    .select("id, event_id, storage_path, original_file_name, display_name, file_extension, visibility, is_internal, is_active, is_duplicate, is_representative, file_status, upload_status")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) {
    return { document: null, error: error?.message ?? "문서를 찾을 수 없습니다." };
  }

  if (!data.storage_path || !isSafeEventStoragePath(data.storage_path)) {
    return { document: null, error: "유효한 Storage 경로가 없습니다." };
  }

  return { document: data as PartnerEventDocumentRecord };
}

/** admin_only·내부·제외·비활성·중복 문서는 관리자만 다운로드/미리보기 가능 */
export function eventDocumentRequiresAdmin(doc: PartnerEventDocumentRecord): boolean {
  if (doc.is_active === false || doc.is_duplicate === true) return true;
  return isAdminOnlyEventDocument({
    file_status: doc.file_status ?? null,
    upload_status: doc.upload_status ?? null,
    visibility: doc.visibility ?? null,
    is_internal: doc.is_internal ?? null,
    is_representative: doc.is_representative ?? null
  });
}

export async function createEventDocumentSignedUrl(
  doc: PartnerEventDocumentRecord,
  mode: "inline" | "attachment"
): Promise<{ url: string | null; error?: string }> {
  const storagePath = doc.storage_path?.trim();
  if (!storagePath || !isSafeEventStoragePath(storagePath)) {
    return { url: null, error: "유효한 Storage 경로가 없습니다." };
  }

  const supabase = createAdminClient();
  const filename = getEventDocumentDownloadFileName(doc);
  const { data, error } = await supabase.storage
    .from(EVENT_DOCUMENTS_BUCKET)
    .createSignedUrl(storagePath, EVENT_DOCUMENT_SIGNED_URL_TTL_SECONDS, {
      download: mode === "attachment" ? filename : false
    });

  if (error || !data?.signedUrl) {
    return { url: null, error: error?.message ?? "Signed URL 생성에 실패했습니다." };
  }

  return { url: data.signedUrl };
}
