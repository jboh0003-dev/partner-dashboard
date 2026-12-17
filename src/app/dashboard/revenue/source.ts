// Whitelist before sending anything to Partner Connect. Quotes and DB settings stay off the wire.
const common = "prjct_cd client_nm";
const fields = {
  invt: (common + " ctrct_cmpny_nm prjct_nm ex_order_year ex_order_qu rcvord_rpblty rcvord_sttus p_cbiaas p_viola p_cmp p_clarinet p_symphony p_legato p_legatodr p_trombone p_concerto p_reverse p_ppp p_etc g_items g_svc g_mnt product_ctrct_ty mber_nm dept_nm").split(" "),
  btndr: (common + " btndr_cd btndr_dt amt_total amt_prd inventory_type amt_mnt amt_svc amt_gds btndr_ctrct_nm ctrct_dt ctrct_sdt ctrct_edt cnsl_ttl_nm cnsl_cn cnsl_stts ord_perf_slmn orgnz_nm btndr_mnbd_nm").split(" "),
  sales: (common + " btndr_cd sls_cd btndr_sls_rnd sls_dt issue_stts amt_total amt_prd amt_gds amt_svc amt_mnt mber_id sls_bln_mm txiv_pblcn_type_cd sls_clm_se_vl").split(" ")
};
type Table = keyof typeof fields;
type Value = string | number | null;
const required = {
  invt: ["prjct_cd", "ctrct_cmpny_nm", "prjct_nm"],
  btndr: ["prjct_cd", "btndr_cd", "btndr_dt", "amt_total", "client_nm"],
  sales: ["prjct_cd", "btndr_cd", "sls_cd", "sls_dt", "issue_stts", "amt_total", "client_nm"]
};
const titles = {invt:"인벤토리", btndr:"수주", sales:"매출"};

export function projectExport(raw:string) {
  let data:Record<string,unknown>;
  try { data = JSON.parse(raw.replace(/^\uFEFF/,"")); }
  catch { throw Error("JSON 형식을 읽을 수 없습니다. CXMS_Check_v1.py로 저장한 원본 파일인지 확인하세요."); }
  if (!data || typeof data.time!=="string" ||
      !/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(data.time) ||
      !Number.isFinite(Date.parse(data.time))) {
    throw Error("추출 시각이 없는 파일입니다. CXMS_Local.json을 선택하세요.");
  }
  function extract(table:Table) {
    const rows=data[table];
    if (!Array.isArray(rows) || !rows.length) throw Error(titles[table]+" 내역이 없습니다. 전체 추출 파일을 선택하세요.");
    return rows.map((row,i)=>{
      if (!row || typeof row!=="object" || required[table].some(k=>!(k in row)&&!(table==="sales"&&["prjct_cd","btndr_cd"].includes(k)))) {
        throw Error(titles[table]+" "+(i+1)+"행에 필수 항목이 없습니다.");
      }
      const out:Record<string,Value>={};
      for (const k of fields[table]) {
        const v:unknown=row[k];
        if ((k==="g_mnt" || k==="amt_mnt") && k in row && (v===null || v==="")) {out[k]=null;continue;}
        if (v===undefined || v===null || v==="") continue;
        if ((typeof v!=="string" && typeof v!=="number") || (typeof v==="string" && v.length>(k==="cnsl_cn"?65535:4096))) {
          throw Error(titles[table]+" "+(i+1)+"행의 형식을 확인하세요.");
        }
        out[k]=v;
      }
      // Preserve empty values for schema checks on the server and missing-key accounting.
      for(const k of required[table]) out[k]??=null;
      return out;
    });
  }
  return {time:data.time,invt:extract("invt"),btndr:extract("btndr"),sales:extract("sales")};
}
