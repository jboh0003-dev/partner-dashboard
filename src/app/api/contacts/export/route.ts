import { publicErrorMessage } from "@/lib/api-error";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfileAuth } from "@/lib/auth/require-admin";
import {
  fetchContactsList, fetchBouncedContactIds, normalizeContactsRoleFilter
} from "@/lib/contacts/contacts-list-query";
import { parseContactListView } from "@/lib/contacts/contact-views";
import { fetchAllRows } from "@/lib/imports/fetch-all-rows";
import {
  buildPartnerDbWorkbook, type PartnerDbMetadata
} from "@/lib/contacts/partner-db-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const profileAuth = await requireProfileAuth();
    if (!profileAuth.ok) return profileAuth.response;
    const params = request.nextUrl.searchParams;
    const view = parseContactListView(params.get("view"));
    const supabase = createAdminClient();
    const bouncedContactIds = view === "bounced" ? await fetchBouncedContactIds(supabase) : undefined;
    const input = {
      view,
      q: params.get("q") || undefined,
      role: normalizeContactsRoleFilter(params.get("role")),
      position: params.get("position") || undefined,
      partnerId: params.get("partnerId") || undefined,
      regionGroup: params.get("regionGroup") || undefined,
      region: params.get("region") || undefined,
      bouncedContactIds
    };
    const [list, partnersData, focalData] = await Promise.all([
      fetchContactsList(supabase, input),
      fetchAllRows<Record<string, unknown>>((from, to) =>
        supabase.from("partners").select("id,external_no,grade,grade_original,grade_override,grade_change_raw,contract_start_date,contract_contact_name,region_group")
          .is("deleted_at", null).or("is_active.is.null,is_active.eq.true")
          .order("id", { ascending: true }).range(from, to) as PromiseLike<{
            data: Record<string, unknown>[] | null;
            error: { message: string } | null;
          }>
      ),
      fetchAllRows<{ id: string }>((from, to) =>
        supabase.from("partner_contacts").select("id").eq("is_primary", true).eq("is_active", true)
          .is("deleted_at", null).is("merged_into_contact_id", null)
          .order("id", { ascending: true }).range(from, to)
      )
    ]);
    if (list.error) throw new Error(list.error);
    const partners = new Map<string, PartnerDbMetadata>(
      (partnersData as unknown as PartnerDbMetadata[]).map(p => [p.id, p])
    );
    const focalIds = new Set<string>(focalData.map(r => String(r.id)));
    const workbook = buildPartnerDbWorkbook(list.rows, partners, focalIds);
    const bytes = await workbook.xlsx.writeBuffer();
    const body = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(body).set(bytes as unknown as Uint8Array);
    const filename = "PartnerConnect_파트너DB_인력현황_" + new Date().toISOString().slice(0, 10).replace(/-/g, "") + ".xlsx";
    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(filename),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    return NextResponse.json(
      { message: publicErrorMessage(error, "인력 엑셀 다운로드 실패") },
      { status: 500 }
    );
  }
}
