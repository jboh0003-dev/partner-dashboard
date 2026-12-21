import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/imports/fetch-all-rows";

/** 검토 큐 중복 적재 방지 키 (같은 업로드 재실행 시 동일 행 재적재 차단) */
export function reviewQueueKey(params: {
  importType: string;
  rowNumber: number;
  companyName: string;
  reason: string;
}): string {
  return [
    params.importType,
    String(params.rowNumber),
    params.companyName.trim().toLowerCase(),
    params.reason.trim()
  ].join("|");
}

export async function fetchPendingReviewQueueKeys(
  supabase: SupabaseClient,
  importType: string
): Promise<Set<string>> {
  const rows = await fetchAllRows<Record<string, unknown>>((from, to) =>
    supabase
      .from("import_review_queue")
      .select("id, row_number, company_name, reason")
      .eq("import_type", importType)
      .eq("status", "pending")
      .order("id", { ascending: true })
      .range(from, to) as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: { message: string } | null;
      }>
  ).catch(() => [] as Record<string, unknown>[]);
  return new Set(
    rows.map((row) =>
      reviewQueueKey({
        importType,
        rowNumber: Number(row.row_number ?? 0),
        companyName: String(row.company_name ?? ""),
        reason: String(row.reason ?? "")
      })
    )
  );
}
