import { isVisibleDocument } from "@/lib/documents/duplicate-detection";
import { getPartnerDocumentTabTypeLabel } from "@/lib/documents/partner-tab-display";
import { ContractPdfDownload } from "@/components/partners/contract-pdf-download";
import { notFound, redirect } from "next/navigation";
import { AnimatedSection } from "@/components/common/animated-section";
import { PageHeader } from "@/components/layout/page-header";
import { PartnerDetailTabs } from "@/components/partners/partner-detail-tabs";
import { fetchPartnerDetailBundle } from "@/lib/data/partner-detail";
import { getCachedViewerAuthContext } from "@/lib/auth/require-admin";
import { getDisplayPartnerGradeLabel } from "@/lib/partners/grade";
import { formatPartnerNo } from "@/lib/partners/partner-no";
import { formatDate } from "@/lib/utils";
import { addPartnerNote } from "./actions";

export default async function PartnerDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  if (tab === "performance") redirect(`/dashboard/revenue?partner=${encodeURIComponent(id)}`);
  const bundle = await fetchPartnerDetailBundle(id);
  const { isAdmin } = await getCachedViewerAuthContext();

  if (!bundle) {
    notFound();
  }

  const hasContract = bundle.documents.some(doc =>
    !doc.deleted_at && isVisibleDocument(doc) && (
      (["partner_contract", "partner_contract_group", "contract"].includes(doc.document_type ?? "") || getPartnerDocumentTabTypeLabel(doc) === "파트너 계약서") ||
      /계약서|partner[ _-]*contract/i.test([doc.display_name, doc.original_filename, doc.file_name].join(" "))
    )
  );
  const p = bundle.partner;
  const fourthCardLabel = p.sales_owner?.trim() ? "영업담당자" : "최종 업데이트";
  const fourthCardValue = p.sales_owner?.trim()
    ? p.sales_owner
    : formatDate(p.updated_at);

  return (
    <>
      <AnimatedSection>
        <PageHeader
          title={p.company_name}
          description="파트너 통합 정보 — 기본정보, 이력, PoC, 장비, 문서를 한곳에서 조회합니다."
        />
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {hasContract && <a className="ui-btn-secondary" href={`?tab=documents#partner-detail-tabs`}>보관 계약서 보기</a>}
          {isAdmin && <ContractPdfDownload company={("contract_display_name" in p && typeof p.contract_display_name === "string" && p.contract_display_name) || p.company_name} grade={getDisplayPartnerGradeLabel(p)} ceo={p.ceo_name} business={p.business_number} start={p.contract_start_date} end={p.contract_end_date} />}
        </div>
      </AnimatedSection>

      <section className="ui-stagger mb-4 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
        <SummaryCard label="파트너번호" value={formatPartnerNo(p)} index={0} />
        <SummaryCard label="등급" value={getDisplayPartnerGradeLabel(p)} index={1} />
        <SummaryCard
          label="계약일자"
          value={p.contract_start_date ? formatDate(p.contract_start_date) : "-"}
          index={2}
        />
        <SummaryCard label={fourthCardLabel} value={fourthCardValue} index={3} />
      </section>

      <section className="ui-stagger mb-6 grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
        <MetricCard label="매출액" value={formatRawMetric(p.revenue_2023)} index={4} />
        <MetricCard label="임직원" value={formatPeopleMetric(p.employee_count)} index={5} />
        <MetricCard label="엔지니어" value={formatPeopleMetric(p.engineer_count)} index={6} />
        <MetricCard label="전담 영업" value={formatPeopleMetric(p.dedicated_sales_count)} index={7} />
        <MetricCard label="전담 기술" value={formatPeopleMetric(p.dedicated_engineer_count)} index={8} />
        <MetricCard label="신용등급" value={formatRawMetric(p.credit_rating)} index={9} />
      </section>

      <AnimatedSection delayMs={120}>
        <div id="partner-detail-tabs" /><PartnerDetailTabs
          bundle={bundle}
          addNoteAction={addPartnerNote}
          initialTab={tab}
          isAdmin={isAdmin}
        />
      </AnimatedSection>
    </>
  );
}

function SummaryCard({
  label,
  value,
  index
}: {
  label: string;
  value: React.ReactNode;
  index: number;
}) {
  return (
    <div
      className="ui-enter-item ui-card min-w-[200px] p-4"
      style={{ ["--enter-index" as string]: index }}
    >
      <div className="text-2xs font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-2 truncate text-lg font-semibold tracking-tight text-slate-950">
        {value}
      </div>
    </div>
  );
}


function MetricCard({
  label,
  value,
  index
}: {
  label: string;
  value: React.ReactNode;
  index: number;
}) {
  return (
    <div
      className="ui-enter-item rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
      style={{ ["--enter-index" as string]: index }}
    >
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div className="mt-1 truncate text-base font-semibold tabular-nums text-slate-950">
        {value}
      </div>
    </div>
  );
}

function formatPeopleMetric(value: string | null | undefined): string {
  const text = value?.trim();
  if (!text || text === "-") return "-";
  if (/^[\d,]+$/.test(text)) return `${text}명`;
  return text;
}

function formatRawMetric(value: string | null | undefined): string {
  const text = value?.trim();
  return text || "-";
}
