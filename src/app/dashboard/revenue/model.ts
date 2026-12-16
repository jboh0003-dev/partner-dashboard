export type Partner={id:string;name:string};
export type Item={id:string;code:string;name:string;client:string;year:string;date:string;type:string;amount:number|null;stage:string;ref:string;cb:number;viola:number;cmp:number};
export const norm=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/\s/g,"").replace(/^(주식회사|\(주\))|(?:주식회사|\(주\))$/g,"");
export function yearOf(v:unknown){
 const y=String(v??"").match(/^(?:FY)?(20\d\d|\d\d)(?:\D|$)/i)?.[1];
 return y?(y.length===2?"20"+y:y):"미정";
}
type RecordRow=Record<string,string|null|number>;
const str=(x:unknown)=>String(x??"").trim();
function amount(v:unknown){
 if(!str(v))return null;
 const n=Number(v);
 if(!Number.isFinite(n))throw Error("금액 형식을 확인하세요.");
 return n;
}
export function parseCXMS(raw:string, directory:Partner[]){
 const d=JSON.parse(raw) as {time:string;invt:RecordRow[];btndr:RecordRow[];sales:RecordRow[]};
 if(!d.time||![d.invt,d.btndr,d.sales].every(a=>Array.isArray(a)&&a.length&&a.every(r=>r&&"prjct_cd" in r)))throw Error("CXMS_Local.json 형식을 확인하세요.");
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
 const skipped={unmatched:0,invalid:0,pending:0};
 for(const r of d.invt){
  const code=str(r.prjct_cd);
  if(!code||projects.has(code))throw Error("프로젝트코드 누락 또는 중복");
  projects.set(code,r);
  const id=resolve(r.ctrct_cmpny_nm);
  if(!id){skipped.unmatched++;continue}
  const vals=Object.keys(r).filter(k=>k.startsWith("p_")).map(k=>amount(r[k])).filter((v):v is number=>v!==null);
  rows.push({id,code,ref:code,name:str(r.prjct_nm),client:str(r.client_nm),year:yearOf(r.ex_order_year),date:str(r.ex_order_qu),type:"영업기회",stage:str(r.rcvord_rpblty)||str(r.rcvord_sttus),amount:vals.length?vals.reduce((a,b)=>a+b,0):null,cb:amount(r.p_cbiaas)||0,viola:amount(r.p_viola)||0,cmp:amount(r.p_cmp)||0});
 }
 for(const sales of [false,true]){
  const group=new Map<string,RecordRow[]>();
  for(const r of sales?d.sales:d.btndr){
   const key=[str(r.prjct_cd),str(r.btndr_cd)];
   if(sales)key.push(str(r.sls_cd));
   if(key.some(k=>!k)){skipped.invalid++;continue}
   const k=JSON.stringify(key);
   const arr=group.get(k)||[];arr.push(r);group.set(k,arr);
  }
  for(const a of group.values()){
   if(a.length!==1){skipped.invalid+=a.length;continue}
   const r=a[0],code=str(r.prjct_cd),p=projects.get(code);
   if(sales&&str(r.issue_stts)!=="결재완료"){skipped.pending++;continue}
   const id=resolve(r.client_nm);
   if(!id){skipped.unmatched++;continue}
   const date=str(sales?r.sls_dt:r.btndr_dt);
   rows.push({id,code,name:str(p?.prjct_nm),client:str(r.client_nm),year:yearOf(date),date,type:sales?"매출":"수주",
    stage:sales?"결재완료":"수주 등록",amount:amount(r.amt_prd),ref:[str(r.btndr_cd),sales?str(r.sls_cd):""].filter(Boolean).join(" · "),cb:0,viola:0,cmp:0});
  }
 }
 if(!rows.length)throw Error("매칭된 파트너가 없습니다.");
 return {rows,skipped,time:d.time};
}
