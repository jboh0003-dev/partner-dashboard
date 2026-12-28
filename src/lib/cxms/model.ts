export type Partner={id:string;name:string};
// Bump when the stored report shape changes. Reports saved before versioning
// have no schemaVersion and are treated as legacy (missing breakdown/review).
export const CXMS_REPORT_SCHEMA_VERSION=1;
export function isLegacyCxmsReport(report:{schemaVersion?:number}){
 return (report.schemaVersion??0)<CXMS_REPORT_SCHEMA_VERSION;
}
const productLabels:Record<string,string>={
 p_cbiaas:"CONTRABASS",p_viola:"VIOLA",p_cmp:"CMP",p_clarinet:"CLARINET",
 p_symphony:"SYMPHONY",p_legato:"LEGATO",p_legatodr:"LEGATO DR",p_trombone:"TROMBONE",
 p_concerto:"CONCERTO",p_reverse:"REVERSE",p_ppp:"PPP",p_etc:"기타 제품"
};
export type RecordDetail={
  salesperson?:string;organization?:string;entity?:string;orderClient?:string;
  memberId?:string;billingMonth?:string;invoiceType?:string;claimType?:string;
  owner?:string;team?:string;contract?:string;signed?:string;start?:string;end?:string;title?:string;body?:string;state?:string};
export type ReviewSale={vrb?:string;order?:string;goods?:number|null;service?:number|null;
  date:string;year:string;code:string;name:string;buyer:string;ref:string;
  reason:string;amount:number|null;product:number|null;maintenance:number|null;
  hasInventory:boolean;hasOrder:boolean;
};
export type VrbLink={no:string;code:string;name:string;client:string;biz:string;cost:string;type:string;approved:boolean};
export type Item={vrb?:string;vrbLinks?:VrbLink[];basis?:string;hasRecord?:boolean;saleRef?:string;detail?:RecordDetail;products?:string[];buyer?:string;maintenance?:number|null;goods?:number|null;service?:number|null;businessType?:string;status?:string;order?:string;product?:number|null;id:string;code:string;name:string;client:string;year:string;date:string;type:string;amount:number|null;stage:string;ref:string;cb:number;viola:number;cmp:number};
export const norm=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/\s/g,"").replace(/^(주식회사|\(주\))|(?:주식회사|\(주\))$/g,"");
export function yearOf(v:unknown){
 const y=String(v??"").match(/^(?:FY)?(20\d\d|\d\d)(?:\D|$)/i)?.[1];
 return y?(y.length===2?"20"+y:y):"미정";
}
type RecordRow=Record<string,string|null|number>;
const str=(x:unknown)=>String(x??"").trim();
function amount(v:unknown){
 if(!str(v))return null;
 if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(str(v)))throw Error("금액 형식을 확인하세요.");
 const n=Number(str(v).replace(/,/g,""));
 if(!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER)throw Error("금액 형식을 확인하세요.");
 return n;
}
export function parseCXMS(raw:string, directory:Partner[]){
 const d=JSON.parse(raw.replace(/^\uFEFF/,"")) as {time:string;invt:RecordRow[];btndr:RecordRow[];sales:RecordRow[]};
 if(typeof d.time!=="string"||!d.time||![d.invt,d.btndr,d.sales].every(a=>Array.isArray(a)&&a.length&&a.every(r=>r&&"prjct_cd" in r)))throw Error("CXMS_Local.json 형식을 확인하세요.");
 const accepted=new Set<RecordRow>();
 const ids=new Map<string,string>();
 for(const p of directory){const k=norm(p.name);ids.set(k,ids.has(k)?"":p.id)}
 function resolve(v:unknown){
  let k=norm(str(v));
  if(k.startsWith("효성"))k="효성인포메이션시스템";
  if(k==="정원앤시스")k="정원엔시스";
  if(k==="엔티에스")k="앤티에스";
  return k?ids.get(k):undefined;
 }
 const projects=new Map<string,RecordRow>(), rows:Item[]=[];
 const orders=new Map<string,string>();
 const skipped={conflict:0,unmatched:0,invalid:0,pending:0};
 for(const r of d.invt){
  const code=str(r.prjct_cd);
  if(!code||projects.has(code))throw Error("프로젝트코드 누락 또는 중복");
  projects.set(code,r);
  const id=resolve(r.ctrct_cmpny_nm);
  if(!id){skipped.unmatched++;continue}
  const vals=Object.keys(r).filter(k=>k.startsWith("p_")).map(k=>amount(r[k])).filter((v):v is number=>v!==null);
  rows.push({id,code,ref:code,
   products:Object.keys(productLabels).filter(k=>amount(r[k])).map(k=>productLabels[k]),
   ...(r.mber_nm||r.dept_nm?{detail:{owner:str(r.mber_nm),team:str(r.dept_nm)}}:{}),
   ...("g_mnt" in r?{maintenance:amount(r.g_mnt),goods:amount(r.g_items),service:amount(r.g_svc)}:{}),
   businessType:str(r.product_ctrct_ty),status:str(r.rcvord_sttus),name:str(r.prjct_nm),client:str(r.client_nm),year:yearOf(r.ex_order_year),date:str(r.ex_order_qu),type:"영업기회",stage:str(r.rcvord_rpblty)||str(r.rcvord_sttus),amount:vals.length?vals.reduce((a,b)=>a+b,0):null,cb:amount(r.p_cbiaas)||0,viola:amount(r.p_viola)||0,cmp:amount(r.p_cmp)||0});
 }
 const review:ReviewSale[]=[];
 const orderRefs=new Set(d.btndr.filter(o=>str(o.cnsl_stts)==="결재완료"&&str(o.prjct_cd)&&str(o.btndr_cd)).map(o=>JSON.stringify([str(o.prjct_cd),str(o.btndr_cd)])));
 const saleRef=(r:RecordRow)=>[str(r.sls_cd),str(r.btndr_sls_rnd)].filter(Boolean).join(" / ");
 function hold(r:RecordRow,reason:string){
   const code=str(r.prjct_cd),p=projects.get(code);
   review.push({order:str(r.btndr_cd),goods:amount(r.amt_gds),service:amount(r.amt_svc),date:str(r.sls_dt),year:yearOf(r.sls_dt),code,name:str(p?.prjct_nm),buyer:str(r.client_nm),
     ref:saleRef(r),reason,amount:amount(r.amt_total),product:amount(r.amt_prd),maintenance:amount(r.amt_mnt),
     hasInventory:!!p,hasOrder:orderRefs.has(JSON.stringify([code,str(r.btndr_cd)]))});
 }
 const buyers=new Map<string,Set<string>>();
 for(const s of d.sales){
  const id=resolve(s.client_nm);
  if(!id||str(s.issue_stts)!=="결재완료")continue;
  const key=JSON.stringify([str(s.prjct_cd),str(s.btndr_cd)]);
  const ids=buyers.get(key)??new Set<string>();
  ids.add(id);
  buyers.set(key,ids);
 }
 for(const sales of [false,true]){
  const group=new Map<string,RecordRow[]>();
  for(const r of sales?d.sales:d.btndr){
   if(sales&&str(r.issue_stts)!=="결재완료"){skipped.pending++;continue}
   if(!sales&&str(r.cnsl_stts)!=="결재완료")continue;
   const key=[str(r.prjct_cd),str(r.btndr_cd)];
   if(sales)key.push(str(r.sls_cd),str(r.btndr_sls_rnd)||"0");
   // A missing order reference is allowed for sales. Never coalesce missing sale or project codes.
   if(!key[0]||!(sales?key[2]:key[1])){skipped.invalid++;if(sales)hold(r,"식별 코드 누락");continue}
   const k=JSON.stringify(key);
   const arr=group.get(k)||[];arr.push(r);group.set(k,arr);
  }
  for(const a of group.values()){
   if(a.length!==1){skipped.invalid+=a.length;if(sales)a.forEach(row=>hold(row,"매출 코드 중복"));continue}
   const r=a[0],code=str(r.prjct_cd),p=projects.get(code);
   const order=str(r.btndr_cd),key=JSON.stringify([code,order]);
   const direct=resolve(r.client_nm);
   const inventoryPartner=resolve(p?.ctrct_cmpny_nm);
   const attached=orders.get(key);
   if(sales&&!inventoryPartner&&direct&&attached&&direct!==attached){
     skipped.conflict++;hold(r,"파트너 불일치");continue
   }
   const buyer=buyers.get(key);
   const id=sales?(inventoryPartner||attached||direct):(inventoryPartner||direct||(buyer?.size===1?[...buyer][0]:undefined));
   if(!id){skipped.unmatched++;if(sales)hold(r,"파트너 미확인");continue}
   accepted.add(r);
   if(!sales)orders.set(key,id);
   const date=str(sales?r.sls_dt:r.btndr_dt);
   const detail:RecordDetail={
     ...(!inventoryPartner&&p&&(p.mber_nm||p.dept_nm)?{owner:str(p.mber_nm),team:str(p.dept_nm)}:{}),
     ...(sales?{memberId:str(r.mber_id),billingMonth:str(r.sls_bln_mm),invoiceType:str(r.txiv_pblcn_type_cd),claimType:str(r.sls_clm_se_vl)}
       :{salesperson:str(r.ord_perf_slmn),organization:str(r.orgnz_nm),entity:str(r.btndr_mnbd_nm),
         orderClient:str(r.client_nm)}),
     contract:str(r.btndr_ctrct_nm),signed:str(r.ctrct_dt),start:str(r.ctrct_sdt),end:str(r.ctrct_edt),
     title:str(r.cnsl_ttl_nm),body:str(r.cnsl_cn),state:str(r.cnsl_stts)};
   rows.push({id,order,code,
    ...(Object.values(detail).some(Boolean)?{detail}:{}),
    ...(sales?{buyer:str(r.client_nm),saleRef:saleRef(r),
      basis:inventoryPartner?"인벤토리 계약업체":attached?"연결 수주":"매출처",
      ...(p&&!inventoryPartner?{products:Object.keys(productLabels).filter(k=>amount(p[k])).map(k=>productLabels[k])}:{})}:{}),
    ...("amt_mnt" in r?{maintenance:amount(r.amt_mnt),goods:amount(r.amt_gds),service:amount(r.amt_svc)}:{}),
    businessType:str(r.inventory_type),name:str(p?.prjct_nm),client:str(p?.client_nm)||str(r.client_nm),year:yearOf(date),date,type:sales?"매출":"수주",
    stage:"결재완료",amount:amount(r.amt_total),product:amount(r.amt_prd),ref:[str(r.btndr_cd),sales?[str(r.sls_cd),str(r.btndr_sls_rnd)].filter(Boolean).join(" / "):""].filter(Boolean).join(" · "),cb:0,viola:0,cmp:0});
  }
 }
 if(!rows.length)throw Error("매칭된 파트너가 없습니다.");

 function audit(type:string,source:RecordRow[],displayed:Item[]){
  const included=source.filter(r=>accepted.has(r));
  const excluded=source.filter(r=>!accepted.has(r));
  const values=source.map(r=>amount(r.amt_total));
  const missing=values.filter(x=>x===null).length;
  const sum=(a:RecordRow[])=>a.reduce((n,r)=>n+(amount(r.amt_total)??0),0);
  const original=sum(source),outside=sum(excluded),inside=sum(included);
  const rendered=displayed.reduce((n,r)=>n+(r.amount??0),0);
  const close=(a:number,b:number)=>Math.abs(a-b)<0.0001;
  if(included.length!==displayed.length||!close(inside,rendered)||!close(original,rendered+outside))
   throw Error("원본과 화면의 건수 또는 금액이 일치하지 않습니다.");
  return {type,count:source.length,included:included.length,excluded:excluded.length,missing,
   original:missing?null:original,inside:included.every(r=>amount(r.amt_total)===null)?null:inside,
   outside:excluded.some(r=>amount(r.amt_total)===null)?null:outside};
 }
 const approved=d.sales.filter(s=>str(s.issue_stts)==="결재완료");
 const checks=[audit("수주",d.btndr,rows.filter(r=>r.type==="수주")),audit("결재완료 매출",approved,rows.filter(r=>r.type==="매출"))];
 if(review.length!==checks[1].excluded||Math.abs(review.reduce((n,r)=>n+(r.amount??0),0)-approved.filter(r=>!accepted.has(r)).reduce((n,r)=>n+(amount(r.amt_total)??0),0))>0.0001)
   throw Error("매출 원장과 확인 대상이 일치하지 않습니다.");
 const report={schemaVersion:CXMS_REPORT_SCHEMA_VERSION,rows,review:review as ReviewSale[]|undefined,skipped,time:d.time,inventory:d.invt.length,orders:d.btndr.length,sales:d.sales.length,checks};
 applyAttributionPolicy(report,directory);
 return report;
}


export type Snapshot = {
  version:string;
  savedAt:string;
  report:ReturnType<typeof parseCXMS>;
};

/** Apply to legacy snapshots before rendering or making manual decisions.
 * A registered inventory partner alone is not evidence of its revenue.
 * Preserve excluded sales in the review ledger, never discard their amounts.
 */
export const isApprovedOrder=(r:Item)=>r.type==="수주"&&(r.detail?.state?.trim()||r.stage)==="결재완료";
const partnerKey=(s:string)=>{let k=norm(s);if(k.startsWith("효성"))k="효성인포메이션시스템";if(k==="정원앤시스")k="정원엔시스";if(k==="엔티에스")k="앤티에스";return k};
export function applyAttributionPolicy(report:{rows:Item[];review?:ReviewSale[];checks?:{type:string;count:number;included:number;excluded:number;inside:number|null;outside:number|null;original:number|null}[]},directory:Partner[]):void{
 const ids=new Map<string,string>();
 for(const p of directory){const k=partnerKey(p.name);ids.set(k,ids.has(k)?"":p.id)}
 const resolve=(s:string|undefined)=>s?ids.get(partnerKey(s)):undefined;
 const names=new Map(directory.map(p=>[p.id,p.name]));
 const approved=new Map<string,Item>();
 const key=(r:Item)=>JSON.stringify([r.code,r.order||""]);
 const inventories=new Set(report.rows.filter(r=>r.type==="영업기회").map(r=>r.code));
 const kept:Item[]=[], held:ReviewSale[]=[];
 for(const r of report.rows)if(isApprovedOrder(r)){
   approved.set(key(r),r);
 }
 for(const r of report.rows){
   if(r.type==="수주"){
     if(isApprovedOrder(r))kept.push({...r,stage:"결재완료"});
     continue;
   }
   if(r.type!=="매출"){kept.push(r);continue}
   const buyer=resolve(r.buyer);
   const order=r.order?approved.get(key(r)):undefined;
   const orderPartner=resolve(order?.detail?.orderClient);
   if(buyer===r.id){kept.push(r);continue}
   if(buyer===undefined&&orderPartner===r.id){kept.push({...r,basis:"확정 수주 계약업체"});continue}
   const ref=r.saleRef||r.ref.split(" · ").slice(1).join(" · ")||(!r.order?r.ref:"")||"—";
   held.push({order:r.order,goods:r.goods,service:r.service,date:r.date,year:r.year,code:r.code,name:r.name,buyer:r.buyer||"",ref,
     amount:r.amount,product:r.product??null,maintenance:r.maintenance??null,hasInventory:inventories.has(r.code),hasOrder:!!order,
     reason:"파트너 귀속 확인 필요 · 후보 "+(names.get(r.id)||"미확인")+(buyer?" · 실제 매출처 불일치":" · 확정 수주/매출처 근거 부족")});
 }
 report.rows=kept;
 if(held.length)report.review=[...(report.review??[]),...held];
 for(const [i,type] of ["수주","매출"].entries()){
   const audit=report.checks?.[i];if(!audit)continue;
   const included=kept.filter(r=>r.type===type);
   audit.included=included.length;audit.excluded=audit.count-included.length;
   audit.inside=included.some(r=>r.amount!=null)?included.reduce((n,r)=>n+(r.amount??0),0):null;
   if(audit.original!=null)audit.outside=audit.original-(audit.inside??0);
   if(i===0)audit.type="수주 원본 (결재완료만 집계)";
 }

}

