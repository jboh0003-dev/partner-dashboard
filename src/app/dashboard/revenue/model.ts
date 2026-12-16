export type Partner={id:string;name:string};
export type Item={order?:string;product?:number|null;id:string;code:string;name:string;client:string;year:string;date:string;type:string;amount:number|null;stage:string;ref:string;cb:number;viola:number;cmp:number};
export const norm=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/\s/g,"").replace(/^(주식회사|\(주\))|(?:주식회사|\(주\))$/g,"");
export function yearOf(v:unknown){
 const y=String(v??"").match(/^(?:FY)?(20\d\d|\d\d)(?:\D|$)/i)?.[1];
 return y?(y.length===2?"20"+y:y):"미정";
}
type RecordRow=Record<string,string|null|number>;
const str=(x:unknown)=>String(x??"").trim();
function amount(v:unknown){
 if(!str(v))return null;
 const n=Number(str(v).replace(/,/g,""));
 if(!Number.isFinite(n))throw Error("금액 형식을 확인하세요.");
 return n;
}
export function parseCXMS(raw:string, directory:Partner[]){
 const d=JSON.parse(raw.replace(/^\uFEFF/,"")) as {time:string;invt:RecordRow[];btndr:RecordRow[];sales:RecordRow[]};
 if(typeof d.time!=="string"||!d.time||![d.invt,d.btndr,d.sales].every(a=>Array.isArray(a)&&a.length&&a.every(r=>r&&"prjct_cd" in r)))throw Error("CXMS_Local.json 형식을 확인하세요.");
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
  rows.push({id,code,ref:code,name:str(r.prjct_nm),client:str(r.client_nm),year:yearOf(r.ex_order_year),date:str(r.ex_order_qu),type:"영업기회",stage:str(r.rcvord_rpblty)||str(r.rcvord_sttus),amount:vals.length?vals.reduce((a,b)=>a+b,0):null,cb:amount(r.p_cbiaas)||0,viola:amount(r.p_viola)||0,cmp:amount(r.p_cmp)||0});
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
   const key=[str(r.prjct_cd),str(r.btndr_cd)];
   if(sales)key.push(str(r.sls_cd),str(r.btndr_sls_rnd)||"0");
   if(key.some(k=>!k)){skipped.invalid++;continue}
   const k=JSON.stringify(key);
   const arr=group.get(k)||[];arr.push(r);group.set(k,arr);
  }
  for(const a of group.values()){
   if(a.length!==1){skipped.invalid+=a.length;continue}
   const r=a[0],code=str(r.prjct_cd),p=projects.get(code);
   if(sales&&str(r.issue_stts)!=="결재완료"){skipped.pending++;continue}
   const order=str(r.btndr_cd),key=JSON.stringify([code,order]);
   const direct=resolve(r.client_nm);
   const attached=sales?orders.get(key):resolve(p?.ctrct_cmpny_nm);
   if(sales&&!attached){skipped.unmatched++;continue}
   if(sales&&direct&&direct!==attached){skipped.conflict++;continue}
   const buyer=buyers.get(key);
   const id=sales?attached:direct||attached||(buyer?.size===1?[...buyer][0]:undefined);
   if(!id){skipped.unmatched++;continue}
   if(!sales)orders.set(key,id);
   const date=str(sales?r.sls_dt:r.btndr_dt);
   rows.push({id,order,code,name:str(p?.prjct_nm),client:str(p?.client_nm)||str(r.client_nm),year:yearOf(date),date,type:sales?"매출":"수주",
    stage:sales?"결재완료":"수주 등록",amount:amount(r.amt_total),product:amount(r.amt_prd),ref:[str(r.btndr_cd),sales?[str(r.sls_cd),str(r.btndr_sls_rnd)].filter(Boolean).join(" / "):""].filter(Boolean).join(" · "),cb:0,viola:0,cmp:0});
  }
 }
 if(!rows.length)throw Error("매칭된 파트너가 없습니다.");
 return {rows,skipped,time:d.time,orders:d.btndr.length,sales:d.sales.length};
}

export function sumAmounts(items:Item[]){
 return items.length && items.every(i=>i.amount!=null)?items.reduce((n,i)=>n+i.amount!,0):null;
}

export function compareDeals(rows:Item[],byId:Map<string,string>,partner:string,year:string,term:string){
 const deals=new Map<string,{id:string;code:string;name:string;client:string;orders:Item[];sales:Item[];stage:string}>();
 const stages=new Map(rows.filter(r=>r.type==="영업기회").map(r=>[r.code,r.stage]));
 for(const r of rows){
  if(!r.order||!byId.has(r.id)||(partner&&partner!==r.id))continue;
  const key=JSON.stringify([r.id,r.code,r.order]);
  const deal=deals.get(key)??{id:r.id,code:r.code,name:r.name,client:r.client,orders:[] as Item[],sales:[] as Item[],stage:stages.get(r.code)||"—"};
  if(r.type==="수주")deal.orders.push(r);
  if(r.type==="매출")deal.sales.push(r);
  deals.set(key,deal);
 }
 return [...deals.values()].filter(d=>d.orders.length===1&&
   [byId.get(d.id)||"",d.code,d.name,d.client,...d.orders.concat(d.sales).map(r=>r.ref)].some(v=>norm(v).includes(norm(term))))
 .map(d=>{
  const orders=d.orders.filter(r=>year==="전체"||year===r.year);
  const sales=d.sales.filter(r=>year==="전체"||year===r.year);
  return {...d,orders,sales,order:d.orders[0],booked:sumAmounts(orders),realized:sumAmounts(sales)};
 }).filter(d=>d.orders.length||d.sales.length).sort((a,b)=>(b.realized??-Infinity)-(a.realized??-Infinity)||b.order.date.localeCompare(a.order.date));
}
