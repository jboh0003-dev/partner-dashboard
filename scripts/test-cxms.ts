/**
 * CXMS parseCXMS / 화이트리스트 / 정정 / 월별 집계 단위 테스트
 * 실행: npx tsx scripts/test-cxms.ts
 */
import {
  parseCXMS,
  isLegacyCxmsReport,
  CXMS_REPORT_SCHEMA_VERSION,
  type Partner,
} from "../src/lib/cxms/model";
import { projectExport, cxmsFieldGroups, cxmsCollectorFieldsPython } from "../src/lib/cxms/source";
import { formatAmount, formatWon, sumNullable, sumAmounts } from "../src/lib/cxms/amounts";
import { reconcile } from "../src/lib/cxms/decisions";
import { prepareOverview, calculate } from "../src/components/dashboard/revenue-series";
import { isCountableSaleValue, saleWithinCutoff } from "../src/lib/cxms/sales-policy";
import { isExpectedWinStage, summarizeCxmsForAgent } from "../src/lib/cxms/agent-summary";
import { revenueToEok } from "../src/lib/partners/contract-status-export";
import { nullIfSentinel } from "../src/lib/partners/sentinel";
import { publicErrorMessage } from "../src/lib/api-error";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const eq = (a: unknown, b: unknown, message: string) =>
  assert(JSON.stringify(a) === JSON.stringify(b), `${message}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);

const directory: Partner[] = [
  { id: "p1", name: "(주)알파" },
  { id: "p2", name: "베타" },
];

const raw = {
  time: "2026-12-22T09:00:00+09:00",
  invt: [
    { prjct_cd: "P1", prjct_nm: "사업1", client_nm: "고객1", ctrct_cmpny_nm: "알파", ex_order_year: "2026", ex_order_qu: "2026-1Q", rcvord_rpblty: "90", rcvord_sttus: "진행", p_cbiaas: 1000, g_items: 10, g_svc: 20, g_mnt: 30, product_ctrct_ty: "솔루션" },
    { prjct_cd: "P2", prjct_nm: "사업2", client_nm: "고객2", ctrct_cmpny_nm: "", ex_order_year: "2026", ex_order_qu: "2026-2Q", rcvord_rpblty: "", rcvord_sttus: "", p_viola: 500 },
    { prjct_cd: "P3", prjct_nm: "사업3", client_nm: "고객3", ctrct_cmpny_nm: "미등록업체", ex_order_year: "2026", ex_order_qu: "", rcvord_rpblty: "", rcvord_sttus: "" },
  ],
  btndr: [
    { prjct_cd: "P1", btndr_cd: "O1", cnsl_stts:"결재완료", btndr_dt: "2026-03-01", client_nm: "알파", amt_total: 500, amt_prd: 300, amt_gds: 100, amt_svc: 50, amt_mnt: 50, inventory_type: "솔루션" },
    { prjct_cd: "P2", btndr_cd: "O2", cnsl_stts:"결재완료", btndr_dt: "2026-04-01", client_nm: "베타", amt_total: 200, amt_prd: 200, amt_mnt: 0 },
  ],
  sales: [
    { prjct_cd: "P1", btndr_cd: "O1", sls_cd: "S1", btndr_sls_rnd: "1", sls_dt: "2026-05-10", client_nm: "알파", issue_stts: "결재완료", amt_total: 400, amt_prd: 250, amt_gds: 80, amt_svc: 30, amt_mnt: 40 },
    { prjct_cd: "P1", btndr_cd: "O1", sls_cd: "S2", btndr_sls_rnd: "1", sls_dt: "2026-06-10", client_nm: "알파", issue_stts: "결재중", amt_total: 999, amt_prd: 999, amt_mnt: 0 },
    { prjct_cd: "P2", btndr_cd: "O2", sls_cd: "S3", btndr_sls_rnd: "1", sls_dt: "2026-07-10", client_nm: "베타", issue_stts: "결재완료", amt_total: 200, amt_prd: 200, amt_mnt: 0 },
    // duplicate unique key -> both excluded to review
    { prjct_cd: "P1", btndr_cd: "O1", sls_cd: "S9", btndr_sls_rnd: "1", sls_dt: "2026-08-10", client_nm: "알파", issue_stts: "결재완료", amt_total: 10, amt_prd: 10, amt_mnt: 0 },
    { prjct_cd: "P1", btndr_cd: "O1", sls_cd: "S9", btndr_sls_rnd: "1", sls_dt: "2026-08-11", client_nm: "알파", issue_stts: "결재완료", amt_total: 10, amt_prd: 10, amt_mnt: 0 },
    // buyer differs from attached order partner and no inventory partner -> conflict
    { prjct_cd: "P2", btndr_cd: "O2", sls_cd: "S4", btndr_sls_rnd: "1", sls_dt: "2026-09-10", client_nm: "알파", issue_stts: "결재완료", amt_total: 70, amt_prd: 70, amt_mnt: 0 },
    // unmatched partner -> review
    { prjct_cd: "P3", btndr_cd: "O3", sls_cd: "S5", btndr_sls_rnd: "1", sls_dt: "2026-10-10", client_nm: "미등록업체", issue_stts: "결재완료", amt_total: 60, amt_prd: 60, amt_mnt: 0 },
    // missing sale code -> review, never coalesced
    { prjct_cd: "P1", btndr_cd: "O1", sls_cd: "", btndr_sls_rnd: "", sls_dt: "2026-11-10", client_nm: "알파", issue_stts: "결재완료", amt_total: 5, amt_prd: 5, amt_mnt: 0 },
  ],
};

const report = parseCXMS(JSON.stringify(raw), directory);

// schema version
eq(report.schemaVersion, CXMS_REPORT_SCHEMA_VERSION, "schemaVersion stamped");
assert(!isLegacyCxmsReport(report), "new report is not legacy");
assert(isLegacyCxmsReport({}), "report without schemaVersion is legacy");
assert(isLegacyCxmsReport({ schemaVersion: 0 }), "schemaVersion 0 is legacy");

// rows: inventory P1 only (P2/P3 unmatched), orders O1/O2, sales S1/S3
const byType = (t: string) => report.rows.filter((r) => r.type === t);
eq(byType("영업기회").map((r) => r.code), ["P1"], "inventory rows");
eq(byType("수주").map((r) => r.order), ["O1", "O2"], "order rows");
eq(byType("매출").map((r) => r.saleRef), ["S1 / 1", "S3 / 1"], "sale rows");

// attribution fallback + basis
const s1 = byType("매출")[0];
eq([s1.id, s1.basis, s1.amount, s1.product, s1.maintenance], ["p1", "인벤토리 계약업체", 400, 250, 40], "S1 attribution/breakdown");
const s3 = byType("매출")[1];
eq([s3.id, s3.basis], ["p2", "연결 수주"], "S3 falls back to attached order partner");

// pending excluded from aggregation and audit
eq(report.skipped.pending, 1, "pending counted");
eq(report.skipped.conflict, 1, "conflict counted");

// review reasons
const reasons = (report.review ?? []).map((r) => r.reason).sort();
eq(reasons, ["매출 코드 중복", "매출 코드 중복", "파트너 미확인", "파트너 불일치", "식별 코드 누락"].sort(), "review reasons");

// audit: original = inside + outside for approved sales and orders
const [orderCheck, salesCheck] = report.checks;
eq([salesCheck.count, salesCheck.included, salesCheck.excluded], [7, 2, 5], "sales check counts");
eq([salesCheck.original, salesCheck.inside, salesCheck.outside], [755, 600, 155], "sales check amounts");
eq([orderCheck.count, orderCheck.included, orderCheck.excluded, orderCheck.original], [2, 2, 0, 700], "order check");

// duplicate inventory project code rejects the whole import
let threw = false;
try {
  parseCXMS(JSON.stringify({ ...raw, invt: [raw.invt[0], raw.invt[0]] }), directory);
} catch { threw = true; }
assert(threw, "duplicate prjct_cd throws");

// breakdown sentinel: without amt_mnt key there is no maintenance field
const noBreakdown = JSON.parse(JSON.stringify(raw));
for (const row of [...noBreakdown.btndr, ...noBreakdown.sales]) delete row.amt_mnt;
const legacyRows = parseCXMS(JSON.stringify(noBreakdown), directory).rows;
assert(legacyRows.filter((r) => r.type === "매출").every((r) => !("maintenance" in r)), "no amt_mnt key -> no breakdown");

// whitelist projection drops unknown fields, keeps required as null
const projected = projectExport(JSON.stringify({
  ...raw,
  invt: raw.invt.map((r) => ({ ...r, secret_field: "x" })),
  sales: raw.sales.map((r) => ({ ...r, secret_field: "x" })),
}));
assert(projected.invt.every((r) => !("secret_field" in r)), "unknown invt field dropped");
assert(projected.sales.every((r) => !("secret_field" in r)), "unknown sales field dropped");
eq(Object.keys(projected.invt[0]).sort(), Object.keys(raw.invt[0]).filter((k) => k !== "secret_field").sort(), "known fields kept");

// collector FIELDS generated from the same whitelist: every field appears,
// base in FIELDS, detail only under INCLUDE_DETAILS, no duplicates per table
const python = cxmsCollectorFieldsPython();
for (const [table, groups] of Object.entries(cxmsFieldGroups)) {
  eq(new Set([...groups.base, ...groups.detail]).size, groups.base.length + groups.detail.length, `${table} fields unique`);
  assert(python.includes(`"${table}": "${groups.base.join(" ")}"`), `${table} base fields in collector`);
  assert(python.includes(`FIELDS["${table}"] += " ${groups.detail.join(" ")}"`), `${table} detail fields in collector`);
}

// amounts helpers
eq(formatAmount(null), "—", "formatAmount null");
eq(formatAmount(1234567), "1,234,567", "formatAmount grouping");
eq(formatWon(1000), "1,000원", "formatWon");
eq(formatWon(undefined), "—", "formatWon missing");
eq(sumNullable([null, undefined]), null, "sumNullable all missing");
eq(sumNullable([100, null, -30]), 70, "sumNullable keeps negatives, skips missing");
eq(sumAmounts([{ amount: null }]), null, "sumAmounts all missing");
eq(sumAmounts([{ amount: 5 }, { amount: null }]), 5, "sumAmounts partial missing");

// decisions: stale when the original amount changed; rows stay untouched
const staleReport = parseCXMS(JSON.stringify(raw), directory);
const entries = reconcile(staleReport, [{
  sale_key: JSON.stringify(["P1", "S1 / 1"]),
  revision: 1,
  decision: { partner: "p2", kind: "원본 유지", note: "", amount: 401, reset: false },
  edited_at: "2026-12-22T00:00:00+09:00",
}], new Set(["p1", "p2"]));
const staleEntry = entries.find((e) => e.ref === "S1 / 1");
assert(staleEntry?.stale && !staleEntry.changed, "amount mismatch marks decision stale");
eq(staleReport.rows.find((r) => r.saleRef === "S1 / 1")?.id, "p1", "stale decision not applied");
// duplicate-key review rows are locked against decisions
assert(entries.filter((e) => e.ref === "S9 / 1").every((e) => e.locked), "duplicate sales locked");

// revenue-series: future sales separated and excluded by default
const overview = prepareOverview(report.rows, directory, report.time, new Date("2026-06-30T00:00:00+09:00"));
const calc = calculate(overview.series["전체 매출"], overview.day, false);
eq([calc.total, calc.future, calc.futureCount], [400, 200, 1], "future sale separated");
eq(calculate(overview.series["전체 매출"], overview.day, true).total, 600, "future included on request");

// sales policy: null excluded everywhere, zero excluded only for breakdown modes
eq(isCountableSaleValue(null, "전체 매출"), false, "null sale not countable");
eq(isCountableSaleValue(0, "전체 매출"), true, "zero total sale countable");
eq(isCountableSaleValue(0, "솔루션"), false, "zero breakdown not countable");
const saleRow = report.rows.find((r) => r.type === "매출")!;
eq(saleWithinCutoff({ ...saleRow, date: "2026-12-31" }, "2026-06-30"), false, "future sale outside cutoff");
eq(saleWithinCutoff({ ...saleRow, date: "" }, "2026-06-30"), false, "dateless sale outside cutoff");

// agent summary reads CXMS snapshot with the same policy
eq(isExpectedWinStage("50(F)"), true, "50F expected");
eq(isExpectedWinStage("50(U)"), false, "50U not expected");
eq(isExpectedWinStage("90"), true, "90 expected");
eq(isExpectedWinStage("25"), false, "25 not expected");
const agent = summarizeCxmsForAgent(report.rows, directory, "2026-06-30", report.time);
eq(agent.salesByPartner.map((r) => [r.id, r.amount]), [["p1", 400]], "agent sales exclude future");

// revenue unit conversion: explicit units only, sign/decimal preserved
eq(revenueToEok("12.5억"), "12.5", "eok decimal kept");
eq(revenueToEok("-3억"), "-3", "negative kept");
eq(revenueToEok("1,500백만원"), "15", "baekman converted");
eq(revenueToEok("5000만원"), "0.5", "manwon converted");
eq(revenueToEok("1500"), "1500", "bare number not guessed");
eq(revenueToEok("(억)"), "", "sentinel blank");
eq(revenueToEok("-"), "", "dash blank");

// sentinel + raw error masking
eq(nullIfSentinel("(명)"), null, "count sentinel null");
eq(nullIfSentinel("10명"), "10명", "real count kept");
eq(publicErrorMessage(new Error('duplicate key value violates unique constraint "x"'), "실패했습니다."), "실패했습니다.", "db error masked");
eq(publicErrorMessage(new Error("이미 등록된 파트너입니다."), "실패했습니다."), "이미 등록된 파트너입니다.", "korean guidance kept");
eq(publicErrorMessage(new Error('[{"code":"invalid_type"}]'), "실패했습니다."), "실패했습니다.", "zod json masked");

console.log("OK: CXMS tests passed");

const correction=structuredClone(raw);
correction.btndr.push({...correction.btndr[0],btndr_cd:"DRAFT",cnsl_stts:"임시저장"});
correction.sales.push({...correction.sales[0],sls_cd:"HOLD",client_nm:"고객1",btndr_cd:"DRAFT"});
const corrected=parseCXMS(JSON.stringify(correction),directory);
assert(!corrected.rows.some(r=>r.order==="DRAFT"),"draft order and unconfirmed buyer excluded");
assert(corrected.review?.some(r=>r.ref==="HOLD / 1"),"held sale survives in review");
const orderProof=structuredClone(raw);
orderProof.sales[0].client_nm="고객1";
const proved=parseCXMS(JSON.stringify(orderProof),directory);
assert(proved.rows.some(r=>r.saleRef==="S1 / 1"&&r.basis==="확정 수주 계약업체"),"approved order partner confirms attribution");
